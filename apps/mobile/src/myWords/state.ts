/**
 * My Words (নিজের শব্দ, `02 §6.6`, T-046) — the pure part. The screen renders; this
 * reads the add field, decides whether a capture was saved or queued for the outbox,
 * which words of a pasted sentence to offer, and what each row's chip says.
 */
import { classifyCaptureInput, type CaptureInput } from '@boro/learning-engine';
import type { BnKey } from '@boro/i18n';
import {
  MY_WORD_LIMITS,
  type CaptureMyWordRequest,
  type CaptureMyWordResponse,
  type MyWord,
  type MyWordListResponse,
  type MyWordLookupToken,
  type MyWordSource,
} from '@boro/schemas';
import { STATUS_COLORS, packStatusKey } from '../vocab/view';

export const MY_WORDS_LIST_KEY = ['my-words', 'list'] as const;
export const MY_WORDS_DECK_KEY = ['my-words', 'deck'] as const;
/**
 * The list screen's look at the deck — whether Practise has anything to open (P130).
 * Its own key, so refreshing it never restarts a deck session in progress.
 */
export const MY_WORDS_DECK_SUMMARY_KEY = ['my-words', 'deck-summary'] as const;

/** What the add field holds: one word, a sentence to pick from, or nothing usable. */
export function readCaptureInput(raw: string): CaptureInput {
  return classifyCaptureInput(raw, MY_WORD_LIMITS.lookupTokens);
}

export type CaptureOutcome =
  | { readonly kind: 'saved'; readonly response: CaptureMyWordResponse }
  /** No network: queued as `word.capture` under the same id; it syncs on its own. */
  | { readonly kind: 'queued' };

export interface CaptureDeps {
  readonly send: (
    captureId: string,
    body: CaptureMyWordRequest,
    idempotencyKey: string,
  ) => Promise<CaptureMyWordResponse>;
  readonly queue: (payload: {
    readonly captureId: string;
    readonly body: CaptureMyWordRequest;
  }) => Promise<unknown>;
  readonly newId: () => string;
  readonly newKey: () => string;
  readonly isNetworkFailure: (err: unknown) => boolean;
}

/**
 * Saves a capture, or queues it when the network is the problem (I2, `05 §8.1`).
 * The device names the capture once, so the online try and the outbox replay are the
 * same capture: if the try landed and only its answer was lost, the replay finds it.
 * Any other failure is the server's verdict and is thrown for the screen to show.
 */
export async function captureOrQueue(
  deps: CaptureDeps,
  body: CaptureMyWordRequest,
): Promise<CaptureOutcome> {
  const captureId = deps.newId();
  try {
    return { kind: 'saved', response: await deps.send(captureId, body, deps.newKey()) };
  } catch (err: unknown) {
    if (!deps.isNetworkFailure(err)) throw err;
    await deps.queue({ captureId, body });
    return { kind: 'queued' };
  }
}

/** The line under the add field after a capture, and the word it names. */
export function captureNote(
  outcome: CaptureOutcome,
  text: string,
): { readonly key: BnKey; readonly word: string } {
  if (outcome.kind === 'queued') return { key: 'myWords.queued', word: text };
  const { myWord, created } = outcome.response;
  return {
    key: created ? 'myWords.added' : 'myWords.already',
    word: myWord.word?.lemma ?? myWord.text,
  };
}

/** `content.word_captured`'s `source` names the paste route `pasted`. */
export function capturedEventSource(source: MyWordSource): 'typed' | 'pasted' | 'tap_gloss' {
  return source === 'paste' ? 'pasted' : source;
}

/** One word the paste picker offers. */
export interface Pickable {
  readonly text: string;
  /** Our Bangla gloss, when the lookup found the word; null offline or for one we lack. */
  readonly gloss: string | null;
}

/**
 * The words of a pasted sentence to offer (`02 §6.6` "paste a sentence"): the whole
 * text first when it is a short phrase, then its words. With a lookup, words the
 * learner already knows or has kept are left out, and ours carry their gloss.
 * Without one (offline), every word is offered and the server sorts it out at sync.
 * `TODO(spec)`: "above their level" is not applied; no learner level is read here.
 */
export function pickables(
  input: { readonly phrase: string | null; readonly tokens: readonly string[] },
  lookup: readonly MyWordLookupToken[] | null,
): Pickable[] {
  const head: Pickable[] = input.phrase === null ? [] : [{ text: input.phrase, gloss: null }];
  if (lookup === null) return [...head, ...input.tokens.map((text) => ({ text, gloss: null }))];
  return [
    ...head,
    ...lookup
      .filter((t) => !t.known && t.text !== input.phrase)
      .map((t) => ({ text: t.text, gloss: t.word?.glossBn ?? null })),
  ];
}

export type ChipColours = (typeof STATUS_COLORS)[keyof typeof STATUS_COLORS] | typeof AI_DRAFT;

/** `02 §6.6`'s "AI draft" badge must read as different: gold, with dark text on gold. */
const AI_DRAFT = { fill: 'reward/fill', text: 'text/on-gold' } as const;
const WAITING = { fill: 'bg/surface-sunken', text: 'text/secondary' } as const;

/** A row's chip: a ready word shows its progress, as in a pack; otherwise its state. */
export function myWordChip(word: MyWord): { readonly key: BnKey; readonly colours: ChipColours } {
  switch (word.state) {
    case 'ready':
      return word.word === null
        ? { key: 'myWords.state.pending', colours: WAITING }
        : { key: packStatusKey(word.word.status), colours: STATUS_COLORS[word.word.status] };
    case 'ai_draft':
      return { key: 'myWords.state.aiDraft', colours: AI_DRAFT };
    case 'unavailable':
      return { key: 'myWords.state.unavailable', colours: WAITING };
    case 'pending':
      return { key: 'myWords.state.pending', colours: WAITING };
  }
}

/** Every loaded page, in order, each capture once (a refetch can shift a page edge). */
export function myWordRows(pages: readonly MyWordListResponse[]): MyWord[] {
  const seen = new Set<string>();
  const out: MyWord[] = [];
  for (const page of pages) {
    for (const row of page.data) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
    }
  }
  return out;
}

/** True when the learner has at least one word of ours to practise. */
export function canStudy(rows: readonly MyWord[]): boolean {
  return rows.some((r) => r.state === 'ready');
}
