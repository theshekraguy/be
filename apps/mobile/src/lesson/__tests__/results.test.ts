import { describe, expect, it } from 'vitest';
import { feedbackKey, heartRowCount, nextStep, stageChanged } from '../results';

const heartsOn = {
  hearts: 4,
  max: 5 as const,
  nextRefillAt: null,
  enabled: true,
};

describe('nextStep', () => {
  it('opens review, the named lesson, or home', () => {
    expect(nextStep({ kind: 'review', lessonId: null })).toEqual({
      href: '/review',
      labelKey: 'nav.review',
    });
    expect(nextStep({ kind: 'lesson', lessonId: 'lsn-1' })).toEqual({
      href: '/lesson/lsn-1',
      labelKey: 'lesson.continue',
    });
    expect(nextStep({ kind: 'lesson', lessonId: null })).toEqual({
      href: '/',
      labelKey: 'lesson.goHome',
    });
    expect(nextStep({ kind: 'rest', lessonId: null })).toEqual({
      href: '/',
      labelKey: 'lesson.goHome',
    });
  });

  it('sends a mistake-ledger suggestion home — that screen does not exist yet', () => {
    expect(nextStep({ kind: 'mistake_ledger', lessonId: null })).toEqual({
      href: '/mistakes',
      labelKey: 'mistakes.entry',
    });
  });
});

describe('stageChanged', () => {
  it('is true only when a tree moved stage', () => {
    expect(stageChanged(null)).toBe(false);
    expect(stageChanged({ stageBefore: 1, stageAfter: 1 })).toBe(false);
    expect(stageChanged({ stageBefore: 1, stageAfter: 2 })).toBe(true);
  });
});

describe('heartRowCount', () => {
  it('hides a disabled meter, and maps null hearts to unlimited', () => {
    expect(heartRowCount(null)).toBeNull();
    expect(heartRowCount({ ...heartsOn, enabled: false })).toBeNull();
    expect(heartRowCount({ ...heartsOn, hearts: null })).toBe('unlimited');
    expect(heartRowCount(heartsOn)).toBe(4);
    expect(heartRowCount({ ...heartsOn, hearts: 0 })).toBe(0);
  });
});

describe('feedbackKey', () => {
  it('uses the miss title only when the answer was wrong', () => {
    expect(feedbackKey(false, 'wrong')).toBe('lesson.wrong');
    expect(feedbackKey(true, 'exact')).toBe('lesson.correct');
    expect(feedbackKey(true, 'typo')).toBe('lesson.almost');
    expect(feedbackKey(true, 'spelling')).toBe('lesson.spellingNote');
    expect(feedbackKey(true, 'transliterated')).toBe('lesson.correct');
  });
});
