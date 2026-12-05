import {
  AdminWordDetail,
  AdminWordLiveGap,
  AdminWordQueueResponse,
  AdminWordReviewResponse,
  type AdminContentStatus,
  type AdminWordDetail as AdminWordDetailType,
  type ApproveAdminWordRequest,
  type Band,
  type Cefr,
  type RejectAdminWordRequest,
  type UpdateAdminWordRequest,
} from '@boro/schemas';
import { AdminApiError, adminFetch } from './api';
import { copy, wordsGap, wordsSense } from './copy';

/**
 * The word editor (`20 §5.3` screen 1, `21 §7`, T-071, AQ33): one word per screen,
 * driven from the keyboard. This module is the screen's logic without React — the
 * queue and word calls, the form model and what an edit sends, and which key does what.
 */

const WORDS_PATH = '/v1/admin/words';

/** The queue's status filter. `in_review` first: that is the reviewer's work. */
export const WORD_QUEUE_STATUSES = [
  'in_review',
  'draft',
  'live',
  'archived',
] as const satisfies readonly AdminContentStatus[];
export type WordQueueStatus = (typeof WORD_QUEUE_STATUSES)[number];

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const satisfies readonly Cefr[];
export const BANDS = ['beginner', 'medium', 'advanced'] as const satisfies readonly Band[];

/** How many mnemonic candidates the number keys reach (`22` T-071: `1/2/3`). */
export const PICK_KEYS = 3;

export function isWordQueueStatus(value: string): value is WordQueueStatus {
  return WORD_QUEUE_STATUSES.some((status) => status === value);
}

export function wordQueueKey(status: WordQueueStatus): readonly ['admin', 'words', string] {
  return ['admin', 'words', status];
}

export function wordKey(id: string): readonly ['admin', 'word', string] {
  return ['admin', 'word', id];
}

/** Query string for `GET /v1/admin/words`, without the leading `?`. */
export function wordQueueQuery(status: WordQueueStatus, cursor?: string): string {
  const search = new URLSearchParams();
  search.set('status', status);
  if (cursor !== undefined && cursor.length > 0) search.set('cursor', cursor);
  return search.toString();
}

export function fetchWordQueue(query: string): Promise<AdminWordQueueResponse> {
  return adminFetch(`${WORDS_PATH}?${query}`, { schema: AdminWordQueueResponse });
}

export function fetchWord(id: string): Promise<AdminWordDetailType> {
  return adminFetch(`${WORDS_PATH}/${id}`, { schema: AdminWordDetail });
}

export function patchWord(id: string, body: UpdateAdminWordRequest): Promise<AdminWordDetailType> {
  return adminFetch(`${WORDS_PATH}/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    schema: AdminWordDetail,
  });
}

export function approveWord(
  id: string,
  body: ApproveAdminWordRequest,
): Promise<AdminWordReviewResponse> {
  return adminFetch(`${WORDS_PATH}/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify(body),
    schema: AdminWordReviewResponse,
  });
}

export function rejectWord(
  id: string,
  body: RejectAdminWordRequest,
): Promise<AdminWordReviewResponse> {
  return adminFetch(`${WORDS_PATH}/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify(body),
    schema: AdminWordReviewResponse,
  });
}

/** The editable fields as the form holds them: strings, `''` for "none". */
export interface WordDraft {
  readonly cefr: Cefr | '';
  readonly band: Band | '';
  readonly ipaGb: string;
  readonly ipaUs: string;
  /** One form per line (CSQ15). */
  readonly wordFamily: string;
  readonly senses: Readonly<
    Record<
      string,
      {
        readonly defSimpleEn: string;
        readonly glossBn: string;
        /** DBQ12 (d). */
        readonly glossBn2: string;
        /** DBQ12 (c). */
        readonly bdErrorNote: string;
        /** One collocation per line. */
        readonly collocations: string;
      }
    >
  >;
  readonly examples: Readonly<Record<string, { readonly textEn: string; readonly textBn: string }>>;
}

export function draftFromWord(word: AdminWordDetailType): WordDraft {
  const senses: Record<string, WordDraft['senses'][string]> = {};
  const examples: Record<string, WordDraft['examples'][string]> = {};
  for (const sense of word.senses) {
    senses[sense.id] = {
      defSimpleEn: sense.defSimpleEn,
      glossBn: sense.glossBn ?? '',
      glossBn2: sense.glossBn2 ?? '',
      bdErrorNote: sense.bdErrorNote ?? '',
      collocations: sense.collocations.join('\n'),
    };
    for (const example of sense.examples) {
      examples[example.id] = { textEn: example.textEn, textBn: example.textBn ?? '' };
    }
  }
  return {
    cefr: word.cefr ?? '',
    band: word.band ?? '',
    ipaGb: word.ipaGb ?? '',
    ipaUs: word.ipaUs ?? '',
    wordFamily: word.wordFamily.join('\n'),
    senses,
    examples,
  };
}

function lines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

export type WordEdits =
  | { readonly kind: 'none' }
  /**
   * A required text was emptied — a definition, an English example, or a Bangla text
   * that exists. The contract cannot blank them (AQ33), so nothing is sent.
   */
  | { readonly kind: 'invalid' }
  | { readonly kind: 'edit'; readonly body: Omit<UpdateAdminWordRequest, 'expectedUpdatedAt'> };

/** What the form would change on the server: only the fields that differ, trimmed. */
export function wordEdits(word: AdminWordDetailType, draft: WordDraft): WordEdits {
  const body: {
    cefr?: Cefr | null;
    band?: Band | null;
    ipaGb?: string | null;
    ipaUs?: string | null;
    wordFamily?: string[];
    senses?: NonNullable<UpdateAdminWordRequest['senses']>;
    examples?: NonNullable<UpdateAdminWordRequest['examples']>;
  } = {};
  let invalid = false;

  const cefr = draft.cefr === '' ? null : draft.cefr;
  if (cefr !== word.cefr) body.cefr = cefr;
  const band = draft.band === '' ? null : draft.band;
  if (band !== word.band) body.band = band;
  const ipaGb = draft.ipaGb.trim() === '' ? null : draft.ipaGb.trim();
  if (ipaGb !== word.ipaGb) body.ipaGb = ipaGb;
  const ipaUs = draft.ipaUs.trim() === '' ? null : draft.ipaUs.trim();
  if (ipaUs !== word.ipaUs) body.ipaUs = ipaUs;
  const family = lines(draft.wordFamily);
  if (!sameList(family, word.wordFamily)) body.wordFamily = family;

  const senses: NonNullable<UpdateAdminWordRequest['senses']> = [];
  const examples: NonNullable<UpdateAdminWordRequest['examples']> = [];
  for (const sense of word.senses) {
    const form = draft.senses[sense.id];
    if (form === undefined) continue;
    const change: NonNullable<UpdateAdminWordRequest['senses']>[number] = { id: sense.id };
    const definition = form.defSimpleEn.trim();
    if (definition === '') invalid = true;
    else if (definition !== sense.defSimpleEn) change.defSimpleEn = definition;
    // A Bangla text that exists can be replaced, not blanked (AQ33).
    for (const key of ['glossBn', 'glossBn2', 'bdErrorNote'] as const) {
      const text = form[key].trim();
      if (text === '' && sense[key] !== null) invalid = true;
      else if (text !== '' && text !== sense[key]) change[key] = text;
    }
    const collocations = lines(form.collocations);
    if (!sameList(collocations, sense.collocations)) change.collocations = collocations;
    if (Object.keys(change).length > 1) senses.push(change);

    for (const example of sense.examples) {
      const ex = draft.examples[example.id];
      if (ex === undefined) continue;
      const exChange: NonNullable<UpdateAdminWordRequest['examples']>[number] = {
        id: example.id,
      };
      const en = ex.textEn.trim();
      if (en === '') invalid = true;
      else if (en !== example.textEn) exChange.textEn = en;
      const bn = ex.textBn.trim();
      if (bn === '' && example.textBn !== null) invalid = true;
      else if (bn !== '' && bn !== example.textBn) exChange.textBn = bn;
      if (Object.keys(exChange).length > 1) examples.push(exChange);
    }
  }
  if (senses.length > 0) body.senses = senses;
  if (examples.length > 0) body.examples = examples;

  if (invalid) return { kind: 'invalid' };
  return Object.keys(body).length === 0 ? { kind: 'none' } : { kind: 'edit', body };
}

/** Each sense's picked mnemonic: on arrival, the one that is live, if any. */
export function initialPicks(word: AdminWordDetailType): Readonly<Record<string, string | null>> {
  const picks: Record<string, string | null> = {};
  for (const sense of word.senses) {
    picks[sense.id] = sense.mnemonics.find((m) => m.status === 'live')?.id ?? null;
  }
  return picks;
}

/** Picking the picked candidate again un-picks it. */
export function togglePick(
  picks: Readonly<Record<string, string | null>>,
  senseId: string,
  mnemonicId: string,
): Readonly<Record<string, string | null>> {
  return { ...picks, [senseId]: picks[senseId] === mnemonicId ? null : mnemonicId };
}

/**
 * The number keys pick on the FIRST sense — the one `21 §7`'s review card shows
 * candidates for. A word with more senses picks the others by click.
 */
export function pickByKey(
  word: AdminWordDetailType,
  picks: Readonly<Record<string, string | null>>,
  index: number,
): Readonly<Record<string, string | null>> {
  const sense = word.senses[0];
  const candidate = sense?.mnemonics[index];
  if (sense === undefined || candidate === undefined) return picks;
  return togglePick(picks, sense.id, candidate.id);
}

export function pickedIds(picks: Readonly<Record<string, string | null>>): string[] {
  return Object.values(picks).filter((id): id is string => id !== null);
}

export type WordKeyAction =
  | { readonly kind: 'approve' }
  | { readonly kind: 'reject' }
  | { readonly kind: 'skip' }
  | { readonly kind: 'pick'; readonly index: number }
  | { readonly kind: 'leave-field' };

export interface KeyPress {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/**
 * What a key does (P101). `Ctrl+Enter` (`⌘+Enter` on a Mac) approves and moves on from
 * anywhere, a text field included. The bare keys — `1/2/3` pick, `s` skips, `x` rejects
 * — act only OUTSIDE a text field, where typing them is not text; `Esc` leaves a field
 * so they work. `Tab` is the browser's own.
 */
export function wordKeyAction(press: KeyPress, inTextField: boolean): WordKeyAction | null {
  if (press.key === 'Enter' && (press.ctrlKey || press.metaKey) && !press.altKey) {
    return { kind: 'approve' };
  }
  if (inTextField) return press.key === 'Escape' ? { kind: 'leave-field' } : null;
  if (press.ctrlKey || press.metaKey || press.altKey) return null;
  const digit = Number.parseInt(press.key, 10);
  if (press.key.length === 1 && digit >= 1 && digit <= PICK_KEYS) {
    return { kind: 'pick', index: digit - 1 };
  }
  if (press.key === 's' || press.key === 'S') return { kind: 'skip' };
  if (press.key === 'x' || press.key === 'X') return { kind: 'reject' };
  return null;
}

/**
 * The lines of a `WORD_NOT_READY` refusal (NQ5), one per missing item, in the server's
 * order: where it is (the word, or a sense and example as the screen numbers them) and
 * what is missing. Empty for any other error.
 *
 * Without the word's detail (Content status lists words, not their senses) a place is
 * numbered by position — `Sense 1, example 2` — with no part of speech.
 */
export function wordGapLines(word: AdminWordDetailType | null, err: unknown): string[] {
  if (!(err instanceof AdminApiError) || err.code !== 'WORD_NOT_READY') return [];
  return err.fields.map((field) => {
    const gap = AdminWordLiveGap.safeParse(field.code);
    const what = gap.success ? wordsGap[gap.data] : field.code;
    return `${gapPlace(word, field.path)}: ${what}`;
  });
}

/** `senses.0.examples.1.textBn` → `Sense 1 (adj), example 2`; a word field → `Word`. */
function gapPlace(word: AdminWordDetailType | null, path: string): string {
  const [head, senseAt, sub, exampleAt] = path.split('.');
  const senseIndex = head === 'senses' && senseAt !== undefined ? Number(senseAt) : NaN;
  const exampleIndex = sub === 'examples' && exampleAt !== undefined ? Number(exampleAt) : NaN;
  if (word === null) {
    if (!Number.isInteger(senseIndex)) return copy.wordsWord;
    const place = `${copy.wordsSenseAt} ${senseIndex + 1}`;
    return Number.isInteger(exampleIndex)
      ? `${place}, ${copy.wordsExample} ${exampleIndex + 1}`
      : place;
  }
  const sense = word.senses[senseIndex];
  if (sense === undefined) return copy.wordsWord;
  const place = wordsSense(sense.ordinal, sense.pos);
  const example = sense.examples[exampleIndex];
  return example === undefined ? place : `${place}, ${copy.wordsExample} ${example.ordinal}`;
}

/** Copy for a failed save, approve or reject. */
export function wordActionMessage(err: unknown): string {
  if (err instanceof AdminApiError && err.status === 403) return copy.wordsForbidden;
  if (err instanceof AdminApiError && err.status === 409) return copy.wordsConflict;
  if (err instanceof AdminApiError && err.code === 'WORD_NOT_READY') return copy.wordsNotReady;
  if (err instanceof AdminApiError && err.status === 422) return copy.wordsInvalid;
  return copy.unexpected;
}

/** `[12/340]` — where this word sits in the queue as it was when the screen loaded. */
export function wordProgress(position: number, total: number): string {
  return `${position} / ${total}`;
}
