import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readSheet } from 'read-excel-file/node';
import { joinLexicon, type JoinReport } from './join.js';
import { parsePack, selectMvpWords, type SelectReport } from './select.js';
import { readJsonlFile, writeJsonFile, writeParsedJsonl } from './io.js';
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
} from './schema.js';
import { FETCH_REPORT, JOIN_REPORT, RAW, SELECT_REPORT, STAGE_BASE } from './sources.js';
import type { StageReport } from './report.js';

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
