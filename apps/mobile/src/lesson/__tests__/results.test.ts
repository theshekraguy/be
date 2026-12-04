import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { treeVisual } from '@boro/learning-engine';
import {
  rewardTiles,
  treeGrowth,
  checkpointView,
  feedbackKey,
  heartRowCount,
  leaveFinishedLesson,
  nextStep,
  stageChanged,
  type CheckpointPath,
} from '../results';

const heartsOn = {
  hearts: 4,
  max: 5 as const,
  nextRefillAt: null,
  enabled: true,
};

describe('leaveFinishedLesson', () => {
  it('replaces the finished lesson, and goes back down to home rather than stacking it', () => {
    expect(leaveFinishedLesson('/lesson/lsn-2')).toEqual({ replace: true });
    expect(leaveFinishedLesson('/review/session')).toEqual({ replace: true });
    expect(leaveFinishedLesson('/')).toEqual({ dismissTo: true });
  });
});

describe('nextStep', () => {
  it('opens review, the named lesson, or home', () => {
    expect(nextStep({ kind: 'review', lessonId: null })).toEqual({
      href: '/review/session',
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

const path: CheckpointPath = {
  units: [
    {
      lessons: [
        { id: 'a', ordinal: 1, title: { bn: 'বাজার', en: 'The market' } },
        { id: 'b', ordinal: 12, title: null },
      ],
    },
    {
      lessons: [{ id: 'c', ordinal: 3, title: { bn: 'নদী', en: 'The river' } }],
    },
  ],
};

describe('checkpointView', () => {
  const bnDigits = createTranslator('bn', true);
  const bnLatin = createTranslator('bn', false);
  const en = createTranslator('en', false);

  it('is absent for an ordinary lesson', () => {
    expect(checkpointView(null, path, bnDigits)).toBeNull();
  });

  it('shows the score and a pass, and offers no repair lessons', () => {
    const view = checkpointView(
      { scorePercent: 75, passed: true, repairLessonIds: ['a', 'b'] },
      path,
      bnDigits,
    );
    expect(view).toEqual({
      heading: 'ইউনিট চেকপয়েন্ট',
      scoreLabel: '৭৫% প্রথম চেষ্টায় ঠিক',
      passed: true,
      outcome: 'পাস! পরের ইউনিট তোমার',
      repairs: [],
    });
  });

  it('offers repair lessons in the given order, skipping an id the path lacks', () => {
    const view = checkpointView(
      { scorePercent: 50, passed: false, repairLessonIds: ['c', 'missing', 'a'] },
      path,
      en,
    );
    expect(view).toEqual({
      heading: 'Unit checkpoint',
      scoreLabel: '50% right first time',
      passed: false,
      outcome: "Let's firm these up",
      repairs: [
        { lessonId: 'c', label: 'The river', href: '/lesson/c' },
        { lessonId: 'a', label: 'The market', href: '/lesson/a' },
      ],
    });
  });

  it('falls back to the lesson ordinal when the title is null, in Bangla digits', () => {
    const view = checkpointView(
      { scorePercent: 0, passed: false, repairLessonIds: ['b', 'b'] },
      path,
      bnDigits,
    );
    expect(view?.scoreLabel).toBe('০% প্রথম চেষ্টায় ঠিক');
    expect(view?.outcome).toBe('আরেকটু ঝালিয়ে নিই');
    expect(view?.repairs).toEqual([{ lessonId: 'b', label: 'পাঠ ১২', href: '/lesson/b' }]);
  });

  it('shows the fail line with no buttons when the path has not loaded', () => {
    const view = checkpointView(
      { scorePercent: 40, passed: false, repairLessonIds: ['a'] },
      null,
      en,
    );
    expect(view?.passed).toBe(false);
    expect(view?.repairs).toEqual([]);
    expect(view?.scoreLabel).toBe('40% right first time');
  });

  it('keeps Latin digits in Bangla when numerals are off', () => {
    const view = checkpointView(
      { scorePercent: 75, passed: false, repairLessonIds: ['b'] },
      path,
      bnLatin,
    );
    expect(view?.scoreLabel).toBe('75% প্রথম চেষ্টায় ঠিক');
    expect(view?.repairs).toEqual([{ lessonId: 'b', label: 'পাঠ 12', href: '/lesson/b' }]);
  });
});

describe('treeGrowth', () => {
  it('reads both scales off the engine curve and flags a new stage', () => {
    const g = treeGrowth({ gpBefore: 40, gpAfter: 75, stageBefore: 0, stageAfter: 1 });
    expect(g.fromScale).toBe(treeVisual(40).scale);
    expect(g.toScale).toBe(treeVisual(75).scale);
    expect(g.toScale).toBeGreaterThan(g.fromScale);
    expect(g.stageUp).toBe(true);
  });

  it('never shrinks, even if the figures arrive the wrong way round (I4)', () => {
    const g = treeGrowth({ gpBefore: 300, gpAfter: 100, stageBefore: 2, stageAfter: 2 });
    expect(g.toScale).toBeGreaterThanOrEqual(g.fromScale);
    expect(g.stageUp).toBe(false);
  });
});

describe('rewardTiles', () => {
  it('shows pearls and streak, and GP only when a tree grew', () => {
    const base = { pearls: 4, streak: { currentLength: 3 }, tree: null };
    expect(rewardTiles(base).map((t) => t.kind)).toEqual(['pearls', 'streak']);
    const grown = rewardTiles({ ...base, tree: { gpAwarded: 16 } });
    expect(grown.map((t) => [t.kind, t.value, t.icon])).toEqual([
      ['pearls', 4, 'pearl'],
      ['streak', 3, 'flame'],
      ['gp', 16, 'tree'],
    ]);
  });

  it('speaks each tile as the full sentence', () => {
    const tr = createTranslator('bn', false);
    const spoken = rewardTiles({
      pearls: 0,
      streak: { currentLength: 1 },
      tree: { gpAwarded: 16 },
    }).map((t) => tr.t(t.spokenKey, t.spokenValues));
    expect(spoken).toEqual(['0 মুক্তা পেলে', '1 দিনের স্ট্রিক', '16 GP পেলে']);
  });
});
