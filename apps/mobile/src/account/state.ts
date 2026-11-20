/**
 * What the account screen decides. Pure: the screen renders and calls the API.
 *
 * The confirm word is the API's literal (`DeletionRequest.confirmText`). The
 * reason limit is the same schema's `.max(500)`. Counts go out through the
 * translator the caller passes (AQ26, P48).
 */
import { type DeletionRequest, type ExportBundle } from '@boro/schemas';
import type { BnKey, Translator } from '@boro/i18n';
import { isAuthRejection } from '../api/errors';
import { learnerCopy } from '../copy';

/** The only string the delete endpoint accepts. Shown as-is in both languages. */
export const DELETE_CONFIRM = 'DELETE';

/**
 * `DeletionRequest.reason`. Kept here so the field and the label share one
 * limit; the unit test checks the schema still agrees.
 */
export const REASON_MAX_CHARS = 500;

/** Two-space indent. The share sheet is plain text; this is the only pretty-print. */
const JSON_INDENT = 2;

/** Trimmed input is exactly the API literal. `delete` and `DELETE!` do not count. */
export function canDelete(typed: string): boolean {
  return typed.trim() === DELETE_CONFIRM;
}

/**
 * The body for `POST /v1/me/delete`, or null when it would be rejected.
 * A blank reason is omitted. A reason over the limit is refused, not sliced,
 * so the learner sees that it did not send.
 *
 * TODO(spec): a whitespace-only reason is omitted, and a real one is trimmed.
 * The brief says the field is optional and at most 500 characters. It does not
 * say whether surrounding spaces are part of the reason.
 */
export function deletionRequest(typed: string, reason: string): DeletionRequest | null {
  if (!canDelete(typed)) return null;
  const trimmed = reason.trim();
  if (trimmed.length === 0) return { confirmText: DELETE_CONFIRM };
  if (trimmed.length > REASON_MAX_CHARS) return null;
  return { confirmText: DELETE_CONFIRM, reason: trimmed };
}

/** `{{count}} / {{max}}`, in the translator's numeral setting. */
export function reasonCountLabel(reason: string, copy: Translator): string {
  return learnerCopy(copy, 'account.reasonCount', { count: reason.length, max: REASON_MAX_CHARS });
}

/**
 * A 401 from the delete call means the token is already dead — the first
 * request anonymised the account and bumped `token_version`. That is success.
 * Any other failure, including being offline, is not.
 */
export function deleteAlreadyGone(err: unknown): boolean {
  return isAuthRejection(err);
}

/** The five sections `ExportBundle` carries that a learner can recognise. */
const SECTION_KEYS = [
  'account.section.progress',
  'account.section.cards',
  'account.section.journal',
  'account.section.notes',
  'account.section.certificates',
] as const satisfies readonly BnKey[];

export interface ExportSectionLine {
  readonly id: (typeof SECTION_KEYS)[number];
  readonly label: string;
}

/** In bundle order: progress, cards, journal, notes, certificates. */
export function exportSections(copy: Translator): readonly ExportSectionLine[] {
  return SECTION_KEYS.map((id) => ({ id, label: learnerCopy(copy, id) }));
}

/** Pretty JSON for the share sheet. The screen must not log this — it is the bundle. */
export function exportJson(bundle: ExportBundle): string {
  return JSON.stringify(bundle, null, JSON_INDENT);
}

/** UTF-8 size of the text the share sheet will carry. Bangla is more than one byte. */
export function exportByteLength(json: string): number {
  return new TextEncoder().encode(json).byteLength;
}

/**
 * UTF-8 bytes, through the translator so the numeral setting applies.
 *
 * TODO(spec): the brief asks for the bundle size and does not name the unit.
 * Bytes, rather than a rounded kilobyte figure, so a small file is not shown as 0.
 */
export function exportSizeLabel(json: string, copy: Translator): string {
  return learnerCopy(copy, 'account.exportSize', { bytes: exportByteLength(json) });
}
