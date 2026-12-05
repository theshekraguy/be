import { z } from 'zod';
import { IsoDateTime, Uuid, paginated } from '../common/primitives.js';
import { VocabDeckResponse, VocabPackWord } from '../content/vocab.js';

/**
 * My Words (নিজের শব্দ) — `02 §6.6`, `03 RV-4`, `20 RV-4`, T-046 (`24 §5` P121–P123).
 *
 * A learner adds a word they met outside the app. v0.1 has three routes in: typed,
 * pasted (a sentence, from which the learner picks words), and tap-to-gloss inside the
 * app. No OCR, no share sheet, no voice (`20 RV-4`).
 *
 * Enrichment's fast path runs at capture: the text is looked up against our live
 * words, and a match joins the learner's set with our reviewed content. A word we do
 * not have is stored as pending. No AI draft is made in v0.1 (the vendor is CSQ6), so
 * `ai_draft` appears only once a draft exists.
 *
 * The device names every capture (a UUID), so a capture made offline replays through
 * `POST /v1/sync/batch` as `word.capture` (I2, `05 §8.1`).
 *
 * Bounds below are abuse limits, not product rules (the P116 precedent).
 */
export const MY_WORD_LIMITS = {
  /** One word or a short phrase, as typed. */
  textChars: 60,
  /** The longest `contextSentence` an old client may still send (accepted, never stored). */
  contextChars: 500,
  /** What `lookup` reads: a pasted passage or one tapped word. */
  lookupChars: 1_000,
  /** At most this many distinct words come back from one lookup. */
  lookupTokens: 40,
} as const;

/** `20 RV-4`'s three capture routes. `user_words.capture_source`'s CHECK allows these. */
export const MyWordSource = z.enum(['typed', 'paste', 'tap_gloss']);
export type MyWordSource = z.infer<typeof MyWordSource>;

/** What the learner sees for a capture — the engine's `myWordState` (P121). */
export const MyWordState = z.enum(['ready', 'ai_draft', 'pending', 'unavailable']);
export type MyWordState = z.infer<typeof MyWordState>;

/** `PUT /v1/my-words/{captureId}` — `Idempotency-Key` required. */
export const CaptureMyWordRequest = z.object({
  text: z.string().min(1).max(MY_WORD_LIMITS.textChars),
  source: MyWordSource,
  /**
   * @deprecated AQ39 (founder, 2026-12-05): the sentence a word was met in is never
   * stored. Still accepted, so an older app or a queued `word.capture` does not fail
   * validation, but the server drops it before storage. Do not send it.
   */
  contextSentence: z.string().max(MY_WORD_LIMITS.contextChars).nullable().default(null),
});
export type CaptureMyWordRequest = z.infer<typeof CaptureMyWordRequest>;

export const MyWord = z.object({
  /** The capture's id: the device's, or an earlier capture's when this was a repeat. */
  id: Uuid,
  /** The normalised text the learner gave (lower case, one space between words). */
  text: z.string().min(1),
  source: MyWordSource,
  state: MyWordState,
  capturedAt: IsoDateTime,
  /**
   * Our word, when `state` is `ready`: the same row the pack word list shows, with
   * the learner's progress on it (`status`). Null otherwise. Only reviewed content is
   * ever shown as a definition (I5, I6).
   */
  word: VocabPackWord.nullable(),
});
export type MyWord = z.infer<typeof MyWord>;

export const CaptureMyWordResponse = z.object({
  myWord: MyWord,
  /**
   * False when the learner already had this word in My Words: the earlier capture is
   * returned and nothing new is stored (P122).
   */
  created: z.boolean(),
});
export type CaptureMyWordResponse = z.infer<typeof CaptureMyWordResponse>;

/** `GET /v1/my-words` — newest capture first, keyset. */
export const MyWordListResponse = paginated(MyWord);
export type MyWordListResponse = z.infer<typeof MyWordListResponse>;

/** `DELETE /v1/my-words/{captureId}`. Leaves the word's SRS card alone (I4, P122). */
export const RemoveMyWordResponse = z.object({ id: Uuid, removed: z.literal(true) });
export type RemoveMyWordResponse = z.infer<typeof RemoveMyWordResponse>;

/**
 * `POST /v1/my-words/lookup` — a passage to pick words from, or one tapped word. A read
 * that writes nothing. The text travels in the body, not the URL: a pasted sentence can
 * be a private message, and URLs end up in proxy logs and in a problem's `instance`.
 */
export const MyWordLookupRequest = z.object({
  text: z.string().min(1).max(MY_WORD_LIMITS.lookupChars),
});
export type MyWordLookupRequest = z.infer<typeof MyWordLookupRequest>;

export const MyWordLookupToken = z.object({
  /** One distinct word of the text, normalised, in first-seen order. */
  text: z.string().min(1),
  /** Our live word it reads as, with its gloss (tap-to-gloss); null when we have none. */
  word: VocabPackWord.nullable(),
  /** Already in My Words, or already in the learner's SRS: not offered again. */
  known: z.boolean(),
});
export type MyWordLookupToken = z.infer<typeof MyWordLookupToken>;

export const MyWordLookupResponse = z.object({ data: z.array(MyWordLookupToken) });
export type MyWordLookupResponse = z.infer<typeof MyWordLookupResponse>;

/**
 * `GET /v1/my-words/deck` — My Words studied the way a pack is (P114, P123): due cards
 * on captured words, then captured words not yet started, graded through the review
 * routes. The pack deck's shape without the pack.
 */
export const MyWordsDeckResponse = VocabDeckResponse.omit({ pack: true });
export type MyWordsDeckResponse = z.infer<typeof MyWordsDeckResponse>;
