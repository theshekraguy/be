import { access, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readSheet } from 'read-excel-file/node';
import {
  ENRICH_BATCH_SIZE,
  enrichWord,
  enrichedRowSchema,
  failedRowSchema,
  planEnrichment,
  type CompleteFn,
  type EnrichedRow,
  type FailedRow,
  type StopReason,
} from './enrich.js';
import { pickPilot, renderReviewSheet } from './pilot.js';
import {
  generateExercises,
  generatedExerciseSchema,
  type GenerateOptions,
  type GenerateReport,
} from './generate.js';
import { joinLexicon, type JoinReport } from './join.js';
import { parsePack, selectMvpWords, type SelectReport } from './select.js';
import {
  atomicWriteFile,
  readJsonlFile,
  writeJsonFile,
  writeJsonlFile,
  writeParsedJsonl,
} from './io.js';
import { normaliseCmudict } from './normalise/cmudict.js';
import { normaliseCefrj } from './normalise/cefrj.js';
import { normaliseNgslDefs } from './normalise/ngsl-defs.js';
import { normaliseNgslSupp } from './normalise/ngsl-supp.js';
import { normaliseNgslStats } from './normalise/ngsl.js';
import {
  canonicalCefrjRow,
  canonicalCmudictRow,
  canonicalLexiconRow,
  canonicalNgslDefRow,
  canonicalNgslRow,
  canonicalNgslSuppRow,
  canonicalSelectedWord,
  cefrjRowSchema,
  cmudictRowSchema,
  lexiconRowSchema,
  ngslDefRowSchema,
  ngslRowSchema,
  ngslSuppRowSchema,
  selectedWordSchema,
  type SelectedWord,
} from './schema.js';
import {
  DRAFT_BASE,
  ENRICH_REPORT,
  EXPORT_REPORT,
  PILOT_SHEET,
  FETCH_REPORT,
  FINAL_BASE,
  GENERATE_REPORT,
  VALIDATE_REPORT,
  JOIN_REPORT,
  RAW,
  SELECT_REPORT,
  STAGE_BASE,
} from './sources.js';
import type { StageReport } from './report.js';
import { validateContent, type ValidateInput, type ValidateReport } from './validate.js';
import { approvedToRecords, type ExportReport } from './exportWords.js';
import type { ApprovedWordRow } from '@boro/db';
import {
  buildWordRecords,
  reviewedRecordsReport,
  wordRecordSchema,
  type BuildRecordsReport,
  type WordRecord,
} from './word.js';

export async function runNormalise(
  rawDir: string,
  stageDir: string,
  log: (message: string) => void = console.log,
): Promise<void> {
  const stats = normaliseNgslStats(await readFile(join(rawDir, RAW.ngslStats), 'utf8'));
  await writeStage(
    stageDir,
    STAGE_BASE.ngsl,
    stats.rows,
    ngslRowSchema,
    canonicalNgslRow,
    stats.report,
  );
  log(stageLine(STAGE_BASE.ngsl, stats.report));

  const supp = normaliseNgslSupp(await readFile(join(rawDir, RAW.ngslSupp), 'utf8'));
  await writeStage(
    stageDir,
    STAGE_BASE.ngslSupp,
    supp.rows,
    ngslSuppRowSchema,
    canonicalNgslSuppRow,
    supp.report,
  );
  log(stageLine(STAGE_BASE.ngslSupp, supp.report));

  const sheet: unknown = await readSheet(join(rawDir, RAW.ngslDefs));
  if (!Array.isArray(sheet)) throw new Error('ngsl-defs: expected a sheet');
  const defs = normaliseNgslDefs(sheet);
  await writeStage(
    stageDir,
    STAGE_BASE.ngslDefs,
    defs.rows,
    ngslDefRowSchema,
    canonicalNgslDefRow,
    defs.report,
  );
  log(stageLine(STAGE_BASE.ngslDefs, defs.report));

  const cefrj = normaliseCefrj(await readFile(join(rawDir, RAW.cefrjVocab), 'utf8'));
  await writeStage(
    stageDir,
    STAGE_BASE.cefrj,
    cefrj.rows,
    cefrjRowSchema,
    canonicalCefrjRow,
    cefrj.report,
  );
  log(stageLine(STAGE_BASE.cefrj, cefrj.report));

  const cmudict = normaliseCmudict(await readFile(join(rawDir, RAW.cmudict), 'utf8'));
  await writeStage(
    stageDir,
    STAGE_BASE.cmudict,
    cmudict.rows,
    cmudictRowSchema,
    canonicalCmudictRow,
    cmudict.report,
  );
  log(stageLine(STAGE_BASE.cmudict, cmudict.report));
}

export async function runJoin(
  stageDir: string,
  log: (message: string) => void = console.log,
): Promise<JoinReport> {
  const ngsl = ngslRowSchema
    .array()
    .parse(await readJsonlFile(join(stageDir, `${STAGE_BASE.ngsl}.jsonl`)));
  const ngslSupp = ngslSuppRowSchema
    .array()
    .parse(await readJsonlFile(join(stageDir, `${STAGE_BASE.ngslSupp}.jsonl`)));
  const ngslDefs = ngslDefRowSchema
    .array()
    .parse(await readJsonlFile(join(stageDir, `${STAGE_BASE.ngslDefs}.jsonl`)));
  const cefrj = cefrjRowSchema
    .array()
    .parse(await readJsonlFile(join(stageDir, `${STAGE_BASE.cefrj}.jsonl`)));
  const cmudict = cmudictRowSchema
    .array()
    .parse(await readJsonlFile(join(stageDir, `${STAGE_BASE.cmudict}.jsonl`)));

  const { rows, report } = joinLexicon({ ngsl, ngslSupp, ngslDefs, cefrj, cmudict });
  await writeParsedJsonl(
    join(stageDir, `${STAGE_BASE.lexicon}.jsonl`),
    rows,
    lexiconRowSchema,
    canonicalLexiconRow,
  );
  await writeJsonFile(join(stageDir, JOIN_REPORT), report);
  const rate = report.ngslToCefrj.rate;
  log(`join: rows=${report.total} ngslToCefrj=${rate} warning=${report.warning ?? 'none'}`);
  return report;
}

/**
 * Stage 3 (`21 §5`): reads the joined lexicon and every `NN-*.txt` pack in `packsDir`,
 * writes `mvp-words.jsonl` and `select.report.json`.
 */
export async function runSelect(
  stageDir: string,
  packsDir: string,
  log: (message: string) => void = console.log,
): Promise<SelectReport> {
  const rows = lexiconRowSchema
    .array()
    .parse(await readJsonlFile(join(stageDir, `${STAGE_BASE.lexicon}.jsonl`)));
  const files = (await readdir(packsDir)).filter((f) => /^\d{2}-.+\.txt$/.test(f)).sort();
  const packs = await Promise.all(
    files.map(async (f) => parsePack(f.slice(0, 2), await readFile(join(packsDir, f), 'utf8'))),
  );
  const { words, report } = selectMvpWords(rows, packs);
  await writeParsedJsonl(
    join(stageDir, `${STAGE_BASE.mvpWords}.jsonl`),
    words,
    selectedWordSchema,
    canonicalSelectedWord,
  );
  await writeJsonFile(join(stageDir, SELECT_REPORT), report);
  log(
    `select: total=${report.total} a1=${report.spine.a1} a2=${report.spine.a2} ` +
      `bd=${report.bd.selected} needsDefinition=${report.bd.needsDefinition} overCap=${report.bd.overCap.length}`,
  );
  return report;
}

export interface EnrichReport {
  readonly selected: number;
  readonly skippedDone: number;
  /** `21 §13` CSQ7: no definition to give the prompt; not sent. */
  readonly heldNoDefinition: readonly string[];
  readonly enriched: number;
  readonly failed: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Why the run ended early (budget, daily limit, breaker, refused), or null. */
  readonly stopped: StopReason | null;
  /** Sendable words not done when the run ended; the next run picks them up. */
  readonly remaining: number;
}

export interface EnrichOptions {
  /** Narrow the selected words before planning — the pilot's sample. */
  readonly only?: (words: SelectedWord[]) => SelectedWord[];
}

/**
 * Stage 4 (`21 §6`): enriches `mvp-words.jsonl` into `draftDir/enriched.jsonl`, 20 words
 * at a time, quarantining failures in `failed.jsonl`. Both files are rewritten
 * atomically after every batch, so an interrupted run loses at most one batch and the
 * next run resumes by lemma. Every row is schema-parsed before it is written.
 *
 * An `EnrichStop` from the adapter (request cap, the vendor's daily limit, an open
 * breaker) ends the run after the batch it happened in: the finished words are saved and
 * the stopped ones are left undone, not quarantined.
 */
export async function runEnrich(
  stageDir: string,
  draftDir: string,
  complete: CompleteFn,
  nowIso: () => string,
  log: (message: string) => void = console.log,
  options: EnrichOptions = {},
): Promise<EnrichReport> {
  const all = selectedWordSchema
    .array()
    .parse(await readJsonlFile(join(stageDir, `${STAGE_BASE.mvpWords}.jsonl`)));
  const words = options.only === undefined ? all : options.only(all);
  const enrichedPath = join(draftDir, `${DRAFT_BASE.enriched}.jsonl`);
  const failedPath = join(draftDir, `${DRAFT_BASE.failed}.jsonl`);
  const enriched: EnrichedRow[] = enrichedRowSchema.array().parse(await readIfExists(enrichedPath));
  const failed: FailedRow[] = failedRowSchema.array().parse(await readIfExists(failedPath));

  const plan = planEnrichment(words, enriched);
  let ok = 0;
  let bad = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let stop: { reason: StopReason; detail: string } | null = null;
  for (let i = 0; i < plan.todo.length && stop === null; i += ENRICH_BATCH_SIZE) {
    const batch = plan.todo.slice(i, i + ENRICH_BATCH_SIZE);
    const results = await Promise.all(batch.map((w) => enrichWord(w, complete, nowIso)));
    for (const r of results) {
      if ('row' in r) {
        enriched.push(r.row);
        ok += 1;
        inputTokens += r.row.inputTokens;
        outputTokens += r.row.outputTokens;
      } else if ('failed' in r) {
        failed.push(r.failed);
        bad += 1;
      } else {
        stop ??= { reason: r.stopped.reason, detail: r.stopped.detail };
      }
    }
    await writeJsonlFile(
      enrichedPath,
      enriched.map((r) => enrichedRowSchema.parse(r)),
    );
    await writeJsonlFile(
      failedPath,
      failed.map((r) => failedRowSchema.parse(r)),
    );
    log(`enrich: ${Math.min(i + batch.length, plan.todo.length)}/${plan.todo.length}`);
  }

  const remaining = plan.todo.length - ok - bad;
  if (stop !== null) {
    log(
      `enrich: stopped (${stop.reason}${stop.detail.length > 0 ? `: ${stop.detail}` : ''}); ` +
        `${remaining} words left for the next run`,
    );
  }
  const report: EnrichReport = {
    selected: words.length,
    skippedDone: plan.skippedDone,
    heldNoDefinition: plan.heldNoDefinition,
    enriched: ok,
    failed: bad,
    inputTokens,
    outputTokens,
    stopped: stop?.reason ?? null,
    remaining,
  };
  await writeJsonFile(join(draftDir, ENRICH_REPORT), report);
  log(
    `enrich: enriched=${ok} failed=${bad} skippedDone=${plan.skippedDone} ` +
      `heldNoDefinition=${plan.heldNoDefinition.length}`,
  );
  return report;
}

/**
 * The CSQ6 pilot: `runEnrich` on a fixed sample of `size` words (`pickPilot`), into its
 * own `pilotDir` so it never mixes with the full batch, then the founder's review sheet
 * at `pilotDir/review-sheet.md`. It never continues to the full batch. Rerunning resumes
 * the same sample by lemma.
 */
export async function runEnrichPilot(
  stageDir: string,
  pilotDir: string,
  size: number,
  complete: CompleteFn,
  nowIso: () => string,
  log: (message: string) => void = console.log,
): Promise<{ report: EnrichReport; sheetPath: string }> {
  let sample: SelectedWord[] = [];
  const report = await runEnrich(stageDir, pilotDir, complete, nowIso, log, {
    only: (words) => {
      sample = pickPilot(words, size);
      return sample;
    },
  });
  const enriched = enrichedRowSchema
    .array()
    .parse(await readIfExists(join(pilotDir, `${DRAFT_BASE.enriched}.jsonl`)));
  const failed = failedRowSchema
    .array()
    .parse(await readIfExists(join(pilotDir, `${DRAFT_BASE.failed}.jsonl`)));
  const sheetPath = join(pilotDir, PILOT_SHEET);
  await atomicWriteFile(
    sheetPath,
    renderReviewSheet({ sample, enriched, failed, generatedAt: nowIso() }),
  );
  log(`pilot: review sheet at ${sheetPath}`);
  return { report, sheetPath };
}

/**
 * Stage 5b (`21 §3`, CSQ10): the approved words (`listApprovedWords`, injected so a test
 * needs no database) joined to `mvp-words.jsonl`, written to `finalDir/words.jsonl` —
 * every row parsed as a word record — with `stageDir/export.report.json`. Rewrites the
 * file whole each run, so a word un-approved since the last run leaves it.
 */
export async function runExport(
  stageDir: string,
  finalDir: string,
  loadApproved: () => Promise<readonly ApprovedWordRow[]>,
  log: (message: string) => void = console.log,
): Promise<ExportReport> {
  const selected = selectedWordSchema
    .array()
    .parse(await readJsonlFile(join(stageDir, `${STAGE_BASE.mvpWords}.jsonl`)));
  const { records, report } = approvedToRecords(await loadApproved(), selected);
  await writeJsonlFile(
    join(finalDir, `${FINAL_BASE.words}.jsonl`),
    records.map((r) => wordRecordSchema.parse(r)),
  );
  await writeJsonFile(join(stageDir, EXPORT_REPORT), report);
  log(
    `export: approved=${report.approved} exported=${report.exported} ` +
      `invalid=${report.invalid.length} notSelected=${report.notSelected.length} ` +
      `selectedNotApproved=${report.selectedNotApproved}`,
  );
  return report;
}

/** Where stages 7 and 8 got their word records. */
export type RecordSource = 'reviewed' | 'draft';

/**
 * The word records stages 7 and 8 read (`21 §3`, CSQ10): `finalDir/words.jsonl`, the
 * reviewed export, when it exists — then only reviewed words are generated for and
 * validated, and only they can be distractors. Without it, the unreviewed drafts
 * (`mvp-words.jsonl` + `enriched.jsonl`), which `08-validate` will not pass.
 */
async function loadRecords(
  stageDir: string,
  draftDir: string,
  finalDir: string,
): Promise<{ records: WordRecord[]; report: BuildRecordsReport; source: RecordSource }> {
  const selected = selectedWordSchema
    .array()
    .parse(await readJsonlFile(join(stageDir, `${STAGE_BASE.mvpWords}.jsonl`)));
  const reviewedPath = join(finalDir, `${FINAL_BASE.words}.jsonl`);
  if (await exists(reviewedPath)) {
    const records = wordRecordSchema.array().parse(await readJsonlFile(reviewedPath));
    return { records, report: reviewedRecordsReport(selected, records), source: 'reviewed' };
  }
  const enriched = enrichedRowSchema
    .array()
    .parse(await readIfExists(join(draftDir, `${DRAFT_BASE.enriched}.jsonl`)));
  return { ...buildWordRecords(selected, enriched), source: 'draft' };
}

export interface GenerateStageReport {
  readonly source: RecordSource;
  readonly records: BuildRecordsReport;
  readonly generate: GenerateReport;
}

/**
 * Stage 7 (`09 §5`, `21 §3`): reads the word records (`loadRecords`: the reviewed export,
 * else the drafts), generates, and writes `finalDir/exercises.jsonl` (every row schema-parsed) and
 * `stageDir/generate-ex.report.json`. Byte-identical on rerun.
 */
export async function runGenerate(
  stageDir: string,
  draftDir: string,
  finalDir: string,
  options: GenerateOptions = {},
  log: (message: string) => void = console.log,
): Promise<GenerateStageReport> {
  const {
    records,
    report: recordsReport,
    source,
  } = await loadRecords(stageDir, draftDir, finalDir);
  const { items, report } = generateExercises(records, options);
  await writeJsonlFile(
    join(finalDir, `${FINAL_BASE.exercises}.jsonl`),
    items.map((item) => generatedExerciseSchema.parse(item)),
  );
  const stageReport: GenerateStageReport = { source, records: recordsReport, generate: report };
  await writeJsonFile(join(stageDir, GENERATE_REPORT), stageReport);
  log(
    `generate-ex: source=${source} words=${report.words} senses=${report.senses} items=${report.items} ` +
      `notEnriched=${recordsReport.notEnriched} spotCheck=${report.spotCheck}`,
  );
  return stageReport;
}

export interface ValidateStageReport {
  readonly source: RecordSource;
  /** How many selected words have a record at all — a word never enriched is not checked. */
  readonly records: BuildRecordsReport;
  readonly validate: ValidateReport;
}

/**
 * Stage 8 (`21 §9`): validates the word records and `finalDir/exercises.jsonl` and writes
 * `stageDir/validate.report.json`. The caller fails the build when `validate.passed` is
 * false. A missing `exercises.jsonl` throws: stage 7 has not run.
 */
export async function runValidate(
  stageDir: string,
  draftDir: string,
  finalDir: string,
  options: Partial<Pick<ValidateInput, 'audioFor' | 'forbiddenTerms'>> = {},
  log: (message: string) => void = console.log,
): Promise<ValidateStageReport> {
  const {
    records,
    report: recordsReport,
    source,
  } = await loadRecords(stageDir, draftDir, finalDir);
  const exercises = generatedExerciseSchema
    .array()
    .parse(await readJsonlFile(join(finalDir, `${FINAL_BASE.exercises}.jsonl`)));
  const { report } = validateContent({ words: records, exercises, ...options });
  const stageReport: ValidateStageReport = { source, records: recordsReport, validate: report };
  await writeJsonFile(join(stageDir, VALIDATE_REPORT), stageReport);
  const failing = Object.entries(report.rules)
    .filter(([, r]) => r.failures > 0)
    .map(([id, r]) => `${id}=${r.failures}`);
  log(
    `validate: ${report.passed ? 'PASS' : 'FAIL'} source=${source} words=${report.words} exercises=${report.exercises} ` +
      `notEnriched=${recordsReport.notEnriched}` +
      (failing.length > 0 ? ` ${failing.join(' ')}` : ''),
  );
  return stageReport;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function readIfExists(path: string): Promise<unknown[]> {
  return (await exists(path)) ? readJsonlFile(path) : [];
}

export function fetchReportPath(stageDir: string): string {
  return join(stageDir, FETCH_REPORT);
}

async function writeStage<T>(
  stageDir: string,
  base: string,
  rows: readonly T[],
  schema: { parse: (value: unknown) => T },
  canonical: (row: T) => T,
  report: StageReport,
): Promise<void> {
  await writeParsedJsonl(join(stageDir, `${base}.jsonl`), rows, schema, canonical);
  await writeJsonFile(join(stageDir, `${base}.report.json`), report);
}

function stageLine(base: string, report: StageReport): string {
  return `${base}: in=${report.in} out=${report.out} rejected=${report.rejected}`;
}
