import { z } from 'zod';

/**
 * The BD-English error corpus (`13 §5`) in its seed shape (`13 §8`,
 * `l1-error-patterns.json`). Only the fields generation reads are kept. The corpus is not
 * yet a file in the repo (T-018 seeds it), so stage 7 runs with none today.
 */
export const errorPatternSchema = z.object({
  wrongForm: z.string().trim().min(1),
  /** `13 §5` writes alternatives as "A / B"; the first is the primary correction. */
  correctForm: z.string().trim().min(1),
  frequencyRank: z.number().int().positive().nullable().optional(),
});
export type ErrorPattern = z.infer<typeof errorPatternSchema>;

interface Token {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

function tokens(sentence: string): Token[] {
  return [...sentence.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** The corrections a pattern accepts, primary first. */
export function corrections(pattern: ErrorPattern): string[] {
  return pattern.correctForm
    .split(/\s+\/\s+/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

export interface ErrorSpan {
  /** Half-open character range of the mistake in `wrongForm`. */
  readonly start: number;
  readonly end: number;
  /** What the learner types to replace it. */
  readonly replacement: string;
  /** The differing tokens before any widening — a one-for-one swap is a confusion pair. */
  readonly wrongCore: readonly string[];
  readonly correctCore: readonly string[];
}

/**
 * Where `wrong` differs from `correct`, by whole tokens: the common prefix and suffix are
 * trimmed and what is left is the span. A pure insertion or deletion leaves one side
 * empty, and an empty span cannot be tapped (the engine scores it as no overlap), so the
 * span is widened by the next token, or the previous one at the end of the sentence.
 */
export function errorSpan(wrong: string, correct: string): ErrorSpan | null {
  const w = tokens(wrong);
  const c = tokens(correct);
  let p = 0;
  while (p < w.length && p < c.length && w[p]?.text === c[p]?.text) p += 1;
  let s = 0;
  while (
    s < w.length - p &&
    s < c.length - p &&
    w[w.length - 1 - s]?.text === c[c.length - 1 - s]?.text
  ) {
    s += 1;
  }
  if (p === w.length && p === c.length) return null;
  const wrongCore = w.slice(p, w.length - s).map((t) => t.text);
  const correctCore = c.slice(p, c.length - s).map((t) => t.text);
  if (wrongCore.length === 0 || correctCore.length === 0) {
    if (s > 0) s -= 1;
    else if (p > 0) p -= 1;
  }
  const first = w[p];
  const last = w[w.length - 1 - s];
  if (first === undefined || last === undefined || last.end <= first.start) return null;
  const replacement = c
    .slice(p, c.length - s)
    .map((t) => t.text)
    .join(' ');
  if (replacement.length === 0) return null;
  return { start: first.start, end: last.end, replacement, wrongCore, correctCore };
}

/** A token as a lemma: lowercased, edge punctuation dropped. */
export function bareToken(token: string): string {
  return token.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/**
 * Known BD confusions (`09 §5.1`: "for *doubt*, offer *question*"): every pattern whose
 * primary correction swaps exactly one word for one other word gives a pair, kept in both
 * directions.
 */
export function confusionPairs(patterns: readonly ErrorPattern[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (a: string, b: string): void => {
    const set = out.get(a) ?? new Set<string>();
    set.add(b);
    out.set(a, set);
  };
  for (const pattern of patterns) {
    const primary = corrections(pattern)[0];
    if (primary === undefined) continue;
    const span = errorSpan(pattern.wrongForm, primary);
    if (span === null || span.wrongCore.length !== 1 || span.correctCore.length !== 1) continue;
    const a = bareToken(span.wrongCore[0] ?? '');
    const b = bareToken(span.correctCore[0] ?? '');
    if (a.length === 0 || b.length === 0 || a === b) continue;
    add(a, b);
    add(b, a);
  }
  return out;
}

/** Whole-word, case-insensitive matcher for a lemma (multi-word lemmas allowed). */
export function lemmaPattern(lemma: string, flags = 'giu'): RegExp {
  const body = lemma
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}'’-])${body}(?![\\p{L}\\p{N}'’-])`, flags);
}
