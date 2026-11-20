import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { PlacementAnswerRequest } from '@boro/schemas';
import { ApiError } from '../../api/errors';
import {
  bandLabelKey,
  placementAnswerBody,
  placementErrorAction,
  progressFraction,
  progressLabel,
  progressPosition,
  resultLabel,
  resumeItem,
} from '../state';

const bnDigits = createTranslator('bn', true);
const bnLatin = createTranslator('bn', false);
const en = createTranslator('en', false);

const form = [
  { ordinal: 3, itemId: 'c' },
  { ordinal: 1, itemId: 'a' },
  { ordinal: 2, itemId: 'b' },
] as const;

describe('resumeItem', () => {
  it('picks the lowest ordinal that has not been answered, and does not reorder the form', () => {
    expect(resumeItem(form, [])).toBe(form[1]);
    expect(resumeItem(form, [1])).toEqual({ ordinal: 2, itemId: 'b' });
    expect(resumeItem(form, [1, 3])?.ordinal).toBe(2);
    expect(resumeItem(form, [1, 1, 2])).toEqual({ ordinal: 3, itemId: 'c' });
    expect(form.map((item) => item.ordinal)).toEqual([3, 1, 2]);
  });

  it('is null when the form is empty or every ordinal is answered', () => {
    expect(resumeItem([], [])).toBeNull();
    expect(resumeItem(form, [2, 3, 1])).toBeNull();
    expect(resumeItem(form, [1, 2, 3, 9])).toBeNull();
  });
});

describe('progress', () => {
  it('counts place in the form, not the raw ordinal', () => {
    expect(progressPosition(form, 1)).toEqual({ current: 1, total: 3 });
    expect(progressPosition(form, 2)).toEqual({ current: 2, total: 3 });
    expect(progressPosition([{ ordinal: 2 }, { ordinal: 9 }, { ordinal: 4 }], 4)).toEqual({
      current: 2,
      total: 3,
    });
  });

  it('is null when that ordinal is not in the form', () => {
    expect(progressPosition([], 1)).toBeNull();
    expect(progressPosition(form, 9)).toBeNull();
  });

  it('labels the place with Bangla digits and refuses a nonsense count', () => {
    expect(progressLabel(3, 15, bnDigits)).toBe('৩/১৫');
    expect(progressLabel(1, 1, bnDigits)).toBe('১/১');
    expect(progressLabel(-1.8, Number.NaN, bnDigits)).toBe('০/০');
    expect(progressLabel(Number.POSITIVE_INFINITY, 4, bnDigits)).toBe('০/৪');
    expect(progressLabel(3, 15, bnLatin)).toBe('3/15');
    expect(progressLabel(3, 15, en)).toBe('3/15');
  });

  it('is a 0–1 fraction, empty until there is a real place, and full past the end', () => {
    expect(progressFraction(0, 15)).toBe(0);
    expect(progressFraction(-1, 15)).toBe(0);
    expect(progressFraction(3, 0)).toBe(0);
    expect(progressFraction(3, -2)).toBe(0);
    expect(progressFraction(Number.NaN, 15)).toBe(0);
    expect(progressFraction(3, Number.POSITIVE_INFINITY)).toBe(0);
    expect(progressFraction(3, 15)).toBe(0.2);
    expect(progressFraction(15, 15)).toBe(1);
    expect(progressFraction(16, 15)).toBe(1);
  });
});

describe('placementErrorAction', () => {
  it('goes home only when the placement cannot be started or is already done', () => {
    expect(placementErrorAction(new ApiError('PLACEMENT_UNAVAILABLE', 404))).toBe('home');
    expect(placementErrorAction(new ApiError('PLACEMENT_ALREADY_COMPLETE', 409))).toBe('home');
  });

  it('keeps every other failure, including offline and an expired attempt, on a retry', () => {
    expect(placementErrorAction(new ApiError('PLACEMENT_NOT_STARTED', 409))).toBe('restart');
    expect(placementErrorAction(new ApiError('NETWORK', 0))).toBe('problem');
    expect(placementErrorAction(new ApiError('TIMEOUT', 0))).toBe('problem');
    expect(placementErrorAction(new ApiError('INTERNAL', 500))).toBe('problem');
    expect(placementErrorAction(new Error('no attempt'))).toBe('problem');
    expect(placementErrorAction(null)).toBe('problem');
  });
});

describe('resultLabel', () => {
  it('names the band and the sub-level, with a Bangla digit', () => {
    expect(bandLabelKey('beginner')).toBe('band.beginner');
    expect(bandLabelKey('medium')).toBe('band.medium');
    expect(bandLabelKey('advanced')).toBe('band.advanced');
    expect(resultLabel('beginner', 1, bnDigits)).toBe('তুমি শুরুর ধাপ ১-এ আছ');
    expect(resultLabel('medium', 3, bnDigits)).toBe('তুমি মাঝারি ধাপ ৩-এ আছ');
    expect(resultLabel('advanced', 5, bnDigits)).toBe('তুমি উঁচু ধাপ ৫-এ আছ');
    expect(resultLabel('beginner', Number.NaN, bnDigits)).toBe('তুমি শুরুর ধাপ ০-এ আছ');
    expect(resultLabel('beginner', 1, bnLatin)).toBe('তুমি শুরুর ধাপ 1-এ আছ');
    expect(resultLabel('medium', 3, en)).toBe('You are at Medium 3');
  });
});

describe('placementAnswerBody', () => {
  it('is the three fields the answer route accepts', () => {
    const body = placementAnswerBody({
      itemId: '018f0b3e-7b2a-7c4d-8e1f-123456789abc',
      answer: { kind: 'option', optionId: 'a' },
      elapsedMs: 1200,
    });
    expect(Object.keys(body).sort()).toEqual(['answer', 'elapsedMs', 'itemId']);
    expect(PlacementAnswerRequest.safeParse(body).success).toBe(true);
  });
});
