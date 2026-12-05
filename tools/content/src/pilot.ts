import { PILOT_SEED } from './constants.js';
import { PROMPT_VERSION, type EnrichedRow, type FailedRow } from './enrich.js';
import type { SelectedWord } from './schema.js';
import { seededRng } from './seeded.js';
import { compareLemmas } from './text.js';

/**
 * The CSQ6 pilot (decided 2026-12-05): a small, fixed sample enriched first, which the
 * founder — a native speaker — judges before the full batch is ever started.
 */

/** Spine vs BD pack, by CEFR-J level: the sample covers each in proportion. */
function stratumOf(word: SelectedWord): string {
  return `${word.source}:${word.cefrjLevel ?? 'none'}`;
}

/** A word's place in the draw: a hash of seed and lemma, so input order never matters. */
function drawKey(seed: string, lemma: string): number {
  return seededRng(`${seed}:${lemma}`)();
}

/**
 * `size` sendable words (a definition is required, like `planEnrichment`), spread over
 * the strata (source × CEFR-J level) in proportion by largest remainder, and within a
 * stratum round-robin over the first pack, so the BD sample touches as many themes as it
 * can. Same words, seed and size → the same sample, in lemma order.
 */
export function pickPilot(
  words: readonly SelectedWord[],
  size: number,
  seed: string = PILOT_SEED,
): SelectedWord[] {
  const sendable = words.filter((w) => w.defSimpleEn !== null);
  if (size >= sendable.length) return [...sendable].sort((a, b) => compareLemmas(a.lemma, b.lemma));

  const strata = new Map<string, SelectedWord[]>();
  for (const w of sendable) {
    const key = stratumOf(w);
    strata.set(key, [...(strata.get(key) ?? []), w]);
  }
  const names = [...strata.keys()].sort(compareLemmas);
  const quota = new Map<string, number>();
  const remainders: { name: string; rest: number }[] = [];
  for (const name of names) {
    const exact = (size * (strata.get(name)?.length ?? 0)) / sendable.length;
    quota.set(name, Math.floor(exact));
    remainders.push({ name, rest: exact - Math.floor(exact) });
  }
  let left = size - [...quota.values()].reduce((a, b) => a + b, 0);
  remainders.sort((a, b) => b.rest - a.rest || compareLemmas(a.name, b.name));
  for (const { name } of remainders) {
    if (left === 0) break;
    quota.set(name, (quota.get(name) ?? 0) + 1);
    left -= 1;
  }

  const picked: SelectedWord[] = [];
  for (const name of names) {
    picked.push(...roundRobinByPack(strata.get(name) ?? [], quota.get(name) ?? 0, seed));
  }
  return picked.sort((a, b) => compareLemmas(a.lemma, b.lemma));
}

function roundRobinByPack(
  words: readonly SelectedWord[],
  take: number,
  seed: string,
): SelectedWord[] {
  const byPack = new Map<string, SelectedWord[]>();
  for (const w of words) {
    const pack = w.packs[0] ?? '';
    byPack.set(pack, [...(byPack.get(pack) ?? []), w]);
  }
  const queues = [...byPack.entries()]
    // Which packs come first is drawn too, so the sample is not always packs 01, 02, 03….
    .sort(
      ([a], [b]) => drawKey(seed, `pack:${a}`) - drawKey(seed, `pack:${b}`) || compareLemmas(a, b),
    )
    .map(([, ws]) =>
      [...ws].sort(
        (a, b) =>
          drawKey(seed, a.lemma) - drawKey(seed, b.lemma) || compareLemmas(a.lemma, b.lemma),
      ),
    );
  const out: SelectedWord[] = [];
  for (let round = 0; out.length < take; round += 1) {
    let any = false;
    for (const q of queues) {
      const w = q[round];
      if (w === undefined) continue;
      any = true;
      if (out.length < take) out.push(w);
    }
    if (!any) break;
  }
  return out;
}

/**
 * The founder's review sheet: every pilot word with what the model wrote, in the order a
 * reviewer reads it, and what to judge. Markdown with lists, not tables, so no Bangla or
 * English text needs escaping.
 */
export function renderReviewSheet(input: {
  readonly sample: readonly SelectedWord[];
  readonly enriched: readonly EnrichedRow[];
  readonly failed: readonly FailedRow[];
  readonly generatedAt: string;
}): string {
  const rows = new Map(
    input.enriched.filter((r) => r.promptVersion === PROMPT_VERSION).map((r) => [r.lemma, r]),
  );
  const failedBy = new Map(input.failed.map((f) => [f.lemma, f]));
  const models = [
    ...new Set([...rows.values()].map((r) => `${r.model} (${r.provider ?? 'unknown provider'})`)),
  ];
  const lines: string[] = [
    '# Enrichment pilot — review sheet',
    '',
    `Generated ${input.generatedAt} · prompt \`${PROMPT_VERSION}\` · model ${models.length > 0 ? models.join(', ') : 'none answered'}`,
    `Words: ${input.sample.length} · enriched ${rows.size} · failed ${[...failedBy.keys()].filter((l) => !rows.has(l)).length}`,
    '',
    'Judge each word as a native speaker (`21 §7.1`): is the Bangla what a Bangladeshi actually says,',
    'in তুমি, ending with দাড়ি? Are the examples natural, short and Bangladeshi? Does a mnemonic build a',
    'sound bridge that lands on the meaning (not a bare translation)? Is anything forbidden (`21 §6`)?',
    'Is the word family right? Then decide: run the full batch, change the prompt, or change model.',
    '',
    'This is a draft. Nothing here reaches a learner without review in the word editor (I6).',
    '',
  ];
  for (const word of input.sample) {
    const packs = word.packs.length > 0 ? word.packs.join(', ') : 'no pack';
    lines.push(`## ${word.lemma}`, '');
    lines.push(
      `*${word.source} · ${word.cefrjLevel ?? 'no level'} · ${packs}* — ${word.defSimpleEn ?? ''}`,
      '',
    );
    const row = rows.get(word.lemma);
    if (row === undefined) {
      const f = failedBy.get(word.lemma);
      lines.push(
        f === undefined
          ? '**Not enriched** (the run stopped before this word).'
          : `**Failed** (${f.reason}${f.issues.length > 0 ? `: ${f.issues.join('; ')}` : ''}).`,
        '',
      );
      continue;
    }
    row.senses.forEach((s, i) => {
      lines.push(`**Sense ${i + 1} (${s.pos})** — ${s.glossBn.join(' / ')}`, '');
      for (const ex of s.examples) lines.push(`- ${ex.en}`, `  ${ex.bn}`);
      if (s.collocations.length > 0) lines.push(`- Collocations: ${s.collocations.join(', ')}`);
      const m = s.mnemonic;
      lines.push(`- Mnemonic (${m.needed ? m.technique : 'not needed — pronunciation tip'}):`);
      m.candidates.forEach((c, j) => lines.push(`  ${j + 1}. ${c}`));
      if (s.bdErrorNote !== null) lines.push(`- BD error note: ${s.bdErrorNote}`);
      lines.push('');
    });
    lines.push(`Word family: ${row.wordFamily.length > 0 ? row.wordFamily.join(', ') : '—'}`, '');
  }
  return `${lines.join('\n')}\n`;
}
