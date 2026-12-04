import { C } from '../constants.js';

/**
 * My Words (নিজের শব্দ) capture — the pure part. `02 §6.6`, `03 RV-4`, `20 RV-4`, T-046.
 *
 * The device and the server read a learner's text the same way: what counts as one
 * word or phrase, which words a pasted sentence offers, and which spellings to try
 * against our word table (the enrichment "fast path"). No lookup happens here; the
 * caller takes `lemmaCandidates` to the database and keeps the first that is live.
 *
 * Only English letters, an inner apostrophe and an inner hyphen make a word. Anything
 * else (digits, Bangla, emoji) separates words or is dropped at the edges.
 */

/** Curly and modifier apostrophes all read as `'`; every dash reads as `-`. */
const APOSTROPHES = /[‘’ʼ`´]/g;
const DASHES = /[‐-―−]/g;
const TOKEN = /[a-z]+(?:['-][a-z]+)*/g;
const WHOLE_TOKEN = /^[a-z]+(?:['-][a-z]+)*$/;

function fold(raw: string): string {
  return raw.normalize('NFKC').replace(APOSTROPHES, "'").replace(DASHES, '-').toLowerCase();
}

/**
 * One word or a short phrase, normalised (lower case, single spaces, edge punctuation
 * dropped), or null when the text is not that: empty, more than
 * `C.myWords.maxPhraseWords` words, or a word with a character no English word has.
 * This is the capture's identity: two captures that normalise alike are one word.
 */
export function normaliseCapture(raw: string): string | null {
  const words = fold(raw)
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-z]+|[^a-z]+$/g, ''))
    .filter((w) => w.length > 0);
  if (words.length === 0 || words.length > C.myWords.maxPhraseWords) return null;
  if (!words.every((w) => WHOLE_TOKEN.test(w))) return null;
  return words.join(' ');
}

/**
 * The distinct words of a text, in the order they first appear, at most `max`.
 * What a pasted sentence offers the learner to pick from (`02 §6.6` "paste a sentence").
 */
export function extractCaptureTokens(text: string, max: number): string[] {
  const seen = new Set<string>();
  for (const match of fold(text).matchAll(TOKEN)) {
    if (seen.size >= max) break;
    seen.add(match[0]);
  }
  return [...seen];
}

export type CaptureInput =
  /** One word or phrase as typed: capture it as it is. */
  | { readonly kind: 'word'; readonly text: string }
  /**
   * More than one word, or sentence punctuation: offer its words one by one, and the
   * whole text as a phrase first when it is short enough to be one.
   */
  | { readonly kind: 'sentence'; readonly phrase: string | null; readonly tokens: string[] }
  /** No English word in it. */
  | { readonly kind: 'none' };

/** How the add field reads what the learner typed or pasted (P121). */
export function classifyCaptureInput(raw: string, maxTokens: number): CaptureInput {
  const tokens = extractCaptureTokens(raw, maxTokens);
  if (tokens.length === 0) return { kind: 'none' };
  const whole = normaliseCapture(raw);
  if (whole !== null && !whole.includes(' ')) {
    return { kind: 'word', text: whole };
  }
  const phrase = whole !== null && whole.includes(' ') ? whole : null;
  return { kind: 'sentence', phrase, tokens: tokens.filter((t) => t !== phrase) };
}

/**
 * Spellings to try against `words.lemma`, best first: the text itself, then the
 * forms a regular English ending would leave (`02 §6.6` step 1, "lemmatise"). For a
 * phrase only the first word is varied ("looked after" → "look after").
 *
 * A guess, not a lemmatiser: it only ever proposes; a spelling counts only if it is
 * a live word in our table, and the text itself always comes first, so a word we
 * have is never read as another. `TODO(spec)`: irregular forms ("went") need a forms
 * table; until then they are stored as pending.
 */
export function lemmaCandidates(normalised: string): string[] {
  const [first = '', ...rest] = normalised.split(' ');
  const tail = rest.length === 0 ? '' : ` ${rest.join(' ')}`;
  const out: string[] = [];
  const push = (stem: string): void => {
    if (stem.length < C.myWords.minStemChars && stem !== first) return;
    const candidate = `${stem}${tail}`;
    if (!out.includes(candidate)) out.push(candidate);
  };

  push(first);
  let base = first;
  if (base.endsWith("'s")) {
    base = base.slice(0, -2);
    push(base);
  } else if (base.endsWith("s'")) {
    base = base.slice(0, -1);
    push(base);
  }

  const undouble = (stem: string): void => {
    const a = stem.at(-1);
    if (a !== undefined && a === stem.at(-2) && !'aeiouls'.includes(a)) push(stem.slice(0, -1));
  };

  if (base.endsWith('ies')) push(`${base.slice(0, -3)}y`);
  if (base.endsWith('es')) push(base.slice(0, -2));
  if (base.endsWith('s') && !base.endsWith('ss')) push(base.slice(0, -1));
  if (base.endsWith('ied')) push(`${base.slice(0, -3)}y`);
  if (base.endsWith('ed')) {
    const stem = base.slice(0, -2);
    push(stem);
    push(base.slice(0, -1));
    undouble(stem);
  }
  if (base.endsWith('ing')) {
    const stem = base.slice(0, -3);
    push(stem);
    push(`${stem}e`);
    undouble(stem);
  }
  return out;
}

/**
 * `word_capture_requests.status` (`06 §7.2`) — the enrichment queue's own states.
 */
export type CaptureStatus = 'queued' | 'matched' | 'drafted' | 'approved' | 'rejected' | 'failed';

/**
 * What the learner sees for one capture (P121):
 * - `ready` — it is one of our live words; our reviewed content is shown (I5, I6);
 * - `ai_draft` — an AI draft exists and is waiting for a human (`02 §6.6` step 2's badge);
 * - `pending` — waiting for us: queued, a draft that failed, or a word since withdrawn;
 * - `unavailable` — a reviewer turned the draft down; we will not be adding it.
 */
export type MyWordState = 'ready' | 'ai_draft' | 'pending' | 'unavailable';

export function myWordState(status: CaptureStatus, wordLive: boolean): MyWordState {
  if ((status === 'matched' || status === 'approved') && wordLive) return 'ready';
  if (status === 'drafted') return 'ai_draft';
  if (status === 'rejected') return 'unavailable';
  return 'pending';
}
