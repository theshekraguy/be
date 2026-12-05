import { z } from 'zod';
import type { SelectedWord } from './schema.js';
import { hasForeignScript } from './script.js';

/**
 * Stage 4 (`21 §6`): AI enrichment. The only place AI touches content, and nothing it
 * writes reaches a learner without a human review (I6, `21 §7`).
 *
 * The model call is injected (`CompleteFn`): the batching, validation, retry and
 * quarantine below do not depend on the vendor. The vendor (`21 §13` CSQ6, decided
 * 2026-12-05) is Cloudflare Workers AI, in `workersAi.ts`.
 */

/**
 * Bump on ANY change to `ENRICH_PROMPT`; every row records it (`09 §6.3`).
 * `enrich-v2`: the word family (`21 §13` CSQ11).
 */
export const PROMPT_VERSION = 'enrich-v2';

/** `21 §6.1`. */
export const ENRICH_BATCH_SIZE = 20;
export const ENRICH_TEMPERATURE = 0.4;

/**
 * At most this many word-family forms (CSQ11). No doc sets a number; it keeps a common
 * verb's inflections and derivations and stops a runaway list. The prompt states it.
 */
export const WORD_FAMILY_MAX = 8;

/**
 * `21 §6`, verbatim — a test holds the doc's copy identical. Placeholders are
 * `{{lemma}}`, `{{pos}}`, `{{cefr}}`, `{{defSimpleEn}}`.
 */
export const ENRICH_PROMPT = `
You are helping build a vocabulary database for a Bangladeshi app that teaches English to Bangla speakers.

For the English word given, return STRICT JSON matching the schema. No prose, no markdown fence.

WORD: {{lemma}}
PART(S) OF SPEECH: {{pos}}
CEFR LEVEL: {{cefr}}
SIMPLE ENGLISH DEFINITION (authoritative — do not contradict it): {{defSimpleEn}}

Schema:
{
  "senses": [{
    "pos": "noun|verb|adj|adv|prep|conj|pron|det",
    "glossBn": ["<primary Bangla meaning>", "<second Bangla meaning or near-synonym>"],
    "examples": [
      { "en": "<natural sentence, max 12 words, CEFR {{cefr}} or easier>", "bn": "<natural Bangla translation>" },
      { "en": "<second sentence, different context>", "bn": "<Bangla>" }
    ],
    "collocations": ["<2-4 common partners>"],
    "mnemonic": {
      "needed": true|false,
      "technique": "sound_alike|story|word_family|direct_map|contrast",
      "candidates": ["<candidate 1>", "<candidate 2>", "<candidate 3>"]
    },
    "bdErrorNote": "<one line in Bangla about the mistake Bangladeshi learners typically make with this word, or null>"
  }],
  "wordFamily": ["<another form of this word: form (pos)>"]
}

RULES — these are not suggestions:

BANGLA GLOSSES
- Use the Bangla a Bangladeshi actually speaks. Keep English loanwords that are normal in Bangladesh
  (স্কুল, অফিস, ব্যাংক, মোবাইল). Do not force literary Bangla nobody says.
- Use দাড়ি (।) not a period to end Bangla sentences.
- Register: তুমি. Never তুই, never আপনি.

EXAMPLE SENTENCES
- Bangladeshi context where it fits naturally: bazaar, CNG, Eid, bank, village, exam, interview, office.
- Never about: politics, religion, communal topics, alcohol, dating, violence, illness of a named person.
- Max 12 words. Use only vocabulary at the stated CEFR level or easier.

MNEMONICS — the house style
- Set "needed": false and technique "direct_map" when the word is already a Bangla loanword or an obvious
  cognate (hospital, doctor, school, bus, ticket, mobile, office). For those, the candidates array should
  contain ONE pronunciation tip instead, e.g.
  "হসপিটাল নয় — /ˈhɒs.pɪ.təl/, 'হস্-পি-টল', প্রথমে জোর।"
- Otherwise build a SOUND BRIDGE: break the English word into Bangla-pronounceable chunks that map to a
  real Bangla word or phrase, then land that bridge on the MEANING.
  Good: "concise → কন-সাইজ → কম সাইজ — ছোট করে বলা"
  Good: "hamper → হাম্প-আর → রাস্তার হাম্প গাড়িকে বাধা দেয়"
  Bad:  "concise → সংক্ষিপ্ত মানে ছোট"  (no bridge, just a translation)
  Bad:  "discard → ডিস মানে থালা"        (sound only, meaning lost)
- Maximum 2 lines each.
- FORBIDDEN in mnemonics: vulgarity, religion, politics, caste or regional mockery, body-shaming,
  gender stereotyping, alcohol, drugs.
- Give exactly 3 candidates so a human can choose.

WORD FAMILY
- List the other common forms of the word: its inflections (decides, decided, deciding) and the words
  made from it (decision, decisive). Write each as "form (pos)", with pos from the list above, e.g.
  "decision (noun)". At most 8.
- Never the word itself, and never a rare or invented form. Use [] when there is no other form.

OUTPUT: JSON only.
`;

const nonEmpty = z.string().trim().min(1);

export const SENSE_POS = ['noun', 'verb', 'adj', 'adv', 'prep', 'conj', 'pron', 'det'] as const;
export type SensePos = (typeof SENSE_POS)[number];

/** `"form (pos)"`, the prompt's word-family shape (`02 §6.3`: `"reluctance (n)"`). */
const FAMILY_ENTRY = new RegExp(`^(\\S(?:.*\\S)?) \\((${SENSE_POS.join('|')})\\)$`, 'u');

/** One word-family entry split into its form and part of speech, or null if malformed. */
export function parseFamilyEntry(entry: string): { form: string; pos: SensePos } | null {
  const m = FAMILY_ENTRY.exec(entry);
  const form = m?.[1];
  const pos = m?.[2] as SensePos | undefined;
  return form === undefined || pos === undefined ? null : { form, pos };
}

/**
 * CSQ11: the other forms of the word, word-level like `06 §4.3`'s `words.word_family`.
 * Each entry is `"form (pos)"`; no form twice (case-insensitive).
 */
export const wordFamilySchema = z
  .array(z.string().refine((e) => parseFamilyEntry(e) !== null, 'expected "form (pos)"'))
  .max(WORD_FAMILY_MAX)
  .superRefine((family, ctx) => {
    const seen = new Set<string>();
    family.forEach((entry, i) => {
      const form = parseFamilyEntry(entry)?.form.toLowerCase();
      if (form === undefined) return;
      if (seen.has(form)) ctx.addIssue({ code: 'custom', path: [i], message: 'duplicate form' });
      seen.add(form);
    });
  });

/**
 * The model's answer, validated exactly as the prompt's schema and rules state: two
 * examples, one or two glosses, and a mnemonic that is either one pronunciation tip
 * (`needed: false`, `direct_map`) or exactly three candidates.
 */
export const enrichedSenseSchema = z
  .object({
    pos: z.enum(SENSE_POS),
    glossBn: z.array(nonEmpty).min(1).max(2),
    examples: z.array(z.object({ en: nonEmpty, bn: nonEmpty })).length(2),
    collocations: z.array(nonEmpty).max(4),
    mnemonic: z.object({
      needed: z.boolean(),
      technique: z.enum(['sound_alike', 'story', 'word_family', 'direct_map', 'contrast']),
      candidates: z.array(nonEmpty).min(1).max(3),
    }),
    bdErrorNote: nonEmpty.nullable(),
  })
  .superRefine((sense, ctx) => {
    const m = sense.mnemonic;
    if (m.needed && m.candidates.length !== 3) {
      ctx.addIssue({ code: 'custom', path: ['mnemonic', 'candidates'], message: 'needs 3' });
    }
    if (!m.needed && (m.technique !== 'direct_map' || m.candidates.length !== 1)) {
      ctx.addIssue({ code: 'custom', path: ['mnemonic'], message: 'direct_map needs 1 tip' });
    }
    const bangla: [(string | number)[], string][] = [
      ...sense.glossBn.map((t, i): [(string | number)[], string] => [['glossBn', i], t]),
      ...sense.examples.map((e, i): [(string | number)[], string] => [['examples', i, 'bn'], e.bn]),
      ...m.candidates.map((t, i): [(string | number)[], string] => [
        ['mnemonic', 'candidates', i],
        t,
      ]),
      ...(sense.bdErrorNote === null
        ? []
        : [[['bdErrorNote'], sense.bdErrorNote] as [(string | number)[], string]]),
    ];
    for (const [path, text] of bangla) {
      if (hasForeignScript(text)) {
        ctx.addIssue({ code: 'custom', path, message: 'letters from another script' });
      }
    }
  });

export const enrichmentSchema = z.object({
  senses: z.array(enrichedSenseSchema).min(1),
  wordFamily: wordFamilySchema,
});
export type Enrichment = z.infer<typeof enrichmentSchema>;

/**
 * One enriched word, with the provenance `09 §6.3` requires on every generated row. A
 * row written before `enrich-v2` has no `wordFamily`; it reads as `[]` so the file still
 * parses, and is ignored anyway as a stale prompt version.
 */
export const enrichedRowSchema = enrichmentSchema.extend({
  wordFamily: wordFamilySchema.default([]),
  lemma: z.string().min(1),
  model: z.string().min(1),
  promptVersion: z.string().min(1),
  /** Who ran `model` (e.g. `cloudflare-workers-ai`). Rows from before CSQ6 have none. */
  provider: z.string().min(1).optional(),
  timestamp: z.string().datetime(),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
});
export type EnrichedRow = z.infer<typeof enrichedRowSchema>;

/** A word that failed twice — quarantined for a human, never silently dropped. */
export const failedRowSchema = z.object({
  lemma: z.string().min(1),
  promptVersion: z.string().min(1),
  timestamp: z.string().datetime(),
  /** Machine-readable reason; never the model's raw text, which can be long. */
  reason: z.enum(['invalid-json', 'schema', 'call-failed']),
  issues: z.array(z.string()),
});
export type FailedRow = z.infer<typeof failedRowSchema>;

export interface Completion {
  readonly text: string;
  readonly model: string;
  /** Recorded on the row beside `model` (`09 §6.3` provenance). */
  readonly provider?: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/**
 * The vendor adapter (CSQ6). Must apply its own timeout; a throw counts as a failed try,
 * except an `EnrichStop`, which ends the run and leaves the word for the next one.
 */
export type CompleteFn = (
  prompt: string,
  opts: { readonly temperature: number },
) => Promise<Completion>;

/**
 * Why a run stopped early. None of these is the word's fault, so a stopped word is not
 * quarantined: it is simply not done, and the next run (resume by lemma) sends it.
 * - `max-requests`: this run's `--max-requests` is spent.
 * - `daily-limit`: the vendor's free daily allowance is spent.
 * - `circuit-open`: too many calls in a row failed, so the rest are not sent.
 * - `vendor-refused`: the vendor rejected the credentials or the account (401/403).
 */
export const STOP_REASONS = [
  'max-requests',
  'daily-limit',
  'circuit-open',
  'vendor-refused',
] as const;
export type StopReason = (typeof STOP_REASONS)[number];

/**
 * A failed call whose message is safe to record in `failed.jsonl`: the adapter builds it
 * from the HTTP status and the vendor's error code, with the token redacted. Recording
 * only the error name left the 2026-12-05 pilot's failures undiagnosable.
 */
export class ReportableCallError extends Error {}

export class EnrichStop extends Error {
  override readonly name = 'EnrichStop';
  constructor(
    readonly reason: StopReason,
    /** For the founder's terminal. Never carries a credential (the adapter redacts). */
    readonly detail: string = '',
  ) {
    super(detail.length > 0 ? `${reason}: ${detail}` : reason);
  }
}

/**
 * At most `max` model calls through `complete` — every call, retries included, since each
 * one costs the vendor's allowance. The count is taken before the await, so 20 calls
 * started together still stop at exactly `max`.
 */
export function limitRequests(complete: CompleteFn, max: number): CompleteFn {
  let used = 0;
  return async (prompt, opts) => {
    if (used >= max) throw new EnrichStop('max-requests', `${max} requests used`);
    used += 1;
    return complete(prompt, opts);
  };
}

/**
 * `21 §6`'s placeholders filled from a selected word. A word with no definition cannot
 * be rendered — the prompt calls the definition authoritative (`21 §13` CSQ7).
 */
export function renderPrompt(word: SelectedWord): string {
  if (word.defSimpleEn === null) throw new Error(`no definition for ${word.lemma}`);
  const fields: Record<string, string> = {
    lemma: word.lemma,
    pos: word.pos.length > 0 ? word.pos.join(', ') : 'unknown',
    cefr: word.cefrjLevel ?? 'unknown',
    defSimpleEn: word.defSimpleEn,
  };
  return ENRICH_PROMPT.replace(/\{\{(\w+)\}\}/g, (all, key: string) => fields[key] ?? all);
}

type Parsed =
  | { readonly ok: true; readonly value: Enrichment }
  | { readonly ok: false; readonly reason: 'invalid-json' | 'schema'; readonly issues: string[] };

/**
 * Strict: the prompt forbids prose and fences, so either is a failure that earns a retry.
 * Given the lemma, a word family that lists the word itself is a schema failure too.
 */
export function parseEnrichment(text: string, lemma?: string): Parsed {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'invalid-json', issues: [] };
  }
  const parsed = enrichmentSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'schema',
      issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    };
  }
  if (lemma !== undefined) {
    const self = parsed.data.wordFamily.findIndex(
      (e) => parseFamilyEntry(e)?.form.toLowerCase() === lemma.toLowerCase(),
    );
    if (self !== -1) {
      return { ok: false, reason: 'schema', issues: [`wordFamily.${self}: the word itself`] };
    }
  }
  return { ok: true, value: parsed.data };
}

/** One word: a try, one retry on any failure (`21 §6.1`), then quarantine. */
export async function enrichWord(
  word: SelectedWord,
  complete: CompleteFn,
  nowIso: () => string,
): Promise<
  | { row: EnrichedRow }
  | { failed: FailedRow }
  | { stopped: { lemma: string; reason: StopReason; detail: string } }
> {
  const prompt = renderPrompt(word);
  let last: { reason: FailedRow['reason']; issues: string[] } = {
    reason: 'call-failed',
    issues: [],
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let completion: Completion;
    try {
      completion = await complete(prompt, { temperature: ENRICH_TEMPERATURE });
    } catch (err) {
      if (err instanceof EnrichStop) {
        return { stopped: { lemma: word.lemma, reason: err.reason, detail: err.detail } };
      }
      // Only a ReportableCallError's message is kept: it is the adapter's own short,
      // redacted reason. Any other error may carry a URL, so it is named only.
      last = {
        reason: 'call-failed',
        issues: [
          err instanceof ReportableCallError
            ? `${err.name}: ${err.message}`
            : err instanceof Error
              ? err.name
              : 'unknown',
        ],
      };
      continue;
    }
    const parsed = parseEnrichment(completion.text, word.lemma);
    if (parsed.ok) {
      return {
        row: {
          lemma: word.lemma,
          senses: parsed.value.senses,
          wordFamily: parsed.value.wordFamily,
          model: completion.model,
          ...(completion.provider === undefined ? {} : { provider: completion.provider }),
          promptVersion: PROMPT_VERSION,
          timestamp: nowIso(),
          inputTokens: completion.inputTokens,
          outputTokens: completion.outputTokens,
        },
      };
    }
    last = { reason: parsed.reason, issues: parsed.issues };
  }
  return {
    failed: {
      lemma: word.lemma,
      promptVersion: PROMPT_VERSION,
      timestamp: nowIso(),
      reason: last.reason,
      issues: last.issues,
    },
  };
}

/**
 * What still needs enriching: resumable by lemma (`21 §6.1`) — anything already in
 * `enriched.jsonl` at this prompt version is skipped — and a word without a definition
 * is held back for CSQ7, never sent with a blank "authoritative" definition.
 */
export function planEnrichment(
  words: readonly SelectedWord[],
  done: readonly Pick<EnrichedRow, 'lemma' | 'promptVersion'>[],
): { todo: SelectedWord[]; skippedDone: number; heldNoDefinition: string[] } {
  const doneSet = new Set(
    done.filter((r) => r.promptVersion === PROMPT_VERSION).map((r) => r.lemma),
  );
  const todo: SelectedWord[] = [];
  const held: string[] = [];
  let skippedDone = 0;
  for (const w of words) {
    if (doneSet.has(w.lemma)) skippedDone += 1;
    else if (w.defSimpleEn === null) held.push(w.lemma);
    else todo.push(w);
  }
  return { todo, skippedDone, heldNoDefinition: held };
}
