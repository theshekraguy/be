/**
 * What the placement screen decides. Pure: the screen renders and calls the API.
 *
 * The form is walked in ordinal order from the first item the server has not
 * recorded yet, so a resumed attempt continues (AQ19). Nothing here talks to
 * the network.
 */
import type { BnKey, Translator } from '@boro/i18n';
import type { Band, PlacementAnswerRequest, SubmittedAnswer } from '@boro/schemas';
import { ApiError } from '../api/errors';
import { learnerCopy } from '../copy';

const BAND_KEYS = {
  beginner: 'band.beginner',
  medium: 'band.medium',
  advanced: 'band.advanced',
} as const satisfies Record<Band, BnKey>;

export function bandLabelKey(band: Band): BnKey {
  return BAND_KEYS[band];
}

/**
 * The first item whose ordinal is not in `answeredOrdinals`, in ordinal order.
 * Null when every item has been answered — the screen then has nothing to ask.
 * The input array is not reordered.
 */
export function resumeItem<T extends { readonly ordinal: number }>(
  items: readonly T[],
  answeredOrdinals: readonly number[],
): T | null {
  const answered = new Set(answeredOrdinals);
  let next: T | null = null;
  for (const item of items) {
    if (answered.has(item.ordinal)) continue;
    if (next === null || item.ordinal < next.ordinal) next = item;
  }
  return next;
}

/**
 * 1-based place of `currentOrdinal` among the items, and how many there are.
 * Null when that ordinal is not in the form. A gap in the ordinals still counts
 * as one step: the learner sees their place in this form, not the raw ordinal.
 */
export function progressPosition(
  items: readonly { readonly ordinal: number }[],
  currentOrdinal: number,
): { readonly current: number; readonly total: number } | null {
  if (!items.some((item) => item.ordinal === currentOrdinal)) return null;
  const before = items.filter((item) => item.ordinal < currentOrdinal).length;
  return { current: before + 1, total: items.length };
}

function countAtLeastZero(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.trunc(value);
}

/** `{{current}}/{{total}}`, in the translator's numeral setting. */
export function progressLabel(current: number, total: number, copy: Translator): string {
  return learnerCopy(copy, 'placement.progress', {
    current: countAtLeastZero(current),
    total: countAtLeastZero(total),
  });
}

/** 0–1 for a progress track. Empty when the counts cannot be a place in the form. */
export function progressFraction(current: number, total: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(total) || total <= 0 || current <= 0) return 0;
  const fraction = current / total;
  return fraction > 1 ? 1 : fraction;
}

export type PlacementErrorAction = 'home' | 'restart' | 'problem';

/**
 * `PLACEMENT_UNAVAILABLE` and `PLACEMENT_ALREADY_COMPLETE` have nothing to fix,
 * so the screen leaves for home without an error. Every other failure, including
 * offline, stays on a retryable problem. `PLACEMENT_NOT_STARTED` means the attempt
 * expired (AQ19: a day) or is gone: re-sending the answer would fail forever, so the
 * screen starts again — the server opens a fresh attempt.
 */
export function placementErrorAction(err: unknown): PlacementErrorAction {
  if (!(err instanceof ApiError)) return 'problem';
  if (err.code === 'PLACEMENT_UNAVAILABLE' || err.code === 'PLACEMENT_ALREADY_COMPLETE') {
    return 'home';
  }
  if (err.code === 'PLACEMENT_NOT_STARTED') return 'restart';
  return 'problem';
}

/** The result line: the localised band, then the sub-level in the numeral setting. */
export function resultLabel(band: Band, subLevel: number, copy: Translator): string {
  return learnerCopy(copy, 'placement.result', {
    band: learnerCopy(copy, bandLabelKey(band)),
    subLevel: countAtLeastZero(subLevel),
  });
}

/** The answer body. Elapsed is the caller's, already clamped to the contract. */
export function placementAnswerBody(input: {
  readonly itemId: string;
  readonly answer: SubmittedAnswer;
  readonly elapsedMs: number;
}): PlacementAnswerRequest {
  return {
    itemId: input.itemId,
    answer: input.answer,
    elapsedMs: input.elapsedMs,
  };
}
