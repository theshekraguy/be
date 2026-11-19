import { describe, expect, it } from 'vitest';
import {
  activeTree,
  chestState,
  continueState,
  dueState,
  goalFraction,
  questLine,
  questProgressLabel,
  sectionBroken,
  sectionPending,
  showStreakHint,
  streakFlame,
} from '../state';

const quest = {
  id: 'q1',
  title: { bn: 'তিনটা পাঠ', en: 'Three lessons' },
  progress: 1,
  target: 3,
  claimed: false,
};

describe('goalFraction', () => {
  it('is empty until there is a positive finite target, and full at the target', () => {
    expect(goalFraction(0, 20)).toBe(0);
    expect(goalFraction(-1, 20)).toBe(0);
    expect(goalFraction(Number.NaN, 20)).toBe(0);
    expect(goalFraction(4, 0)).toBe(0);
    expect(goalFraction(4, -2)).toBe(0);
    expect(goalFraction(4, Number.POSITIVE_INFINITY)).toBe(0);
    expect(goalFraction(8, 20)).toBe(0.4);
    expect(goalFraction(20, 20)).toBe(1);
    expect(goalFraction(21, 20)).toBe(1);
  });
});

describe('streak', () => {
  it('hints only before today has counted, and lights the flame only then', () => {
    expect(showStreakHint(false)).toBe(true);
    expect(showStreakHint(true)).toBe(false);
    expect(streakFlame(true)).toBe('reward/text');
    expect(streakFlame(false)).toBe('text/tertiary');
  });
});

describe('continueState', () => {
  it('opens the next lesson, or stops when the path is finished', () => {
    expect(continueState('lsn-9')).toEqual({ kind: 'next', href: '/lesson/lsn-9' });
    expect(continueState(null)).toEqual({ kind: 'done' });
  });
});

describe('dueState', () => {
  it('offers review only for a positive count', () => {
    expect(dueState(4)).toEqual({ kind: 'due', count: 4 });
    expect(dueState(0)).toEqual({ kind: 'clear' });
    expect(dueState(-1)).toEqual({ kind: 'clear' });
    expect(dueState(Number.NaN)).toEqual({ kind: 'clear' });
  });
});

describe('quests', () => {
  it('labels progress with Bangla digits and marks a reached target done', () => {
    expect(questProgressLabel(1, 3)).toBe('অগ্রগতি ১ / ৩');
    expect(questLine(quest).done).toBe(false);
    expect(questLine({ ...quest, progress: 3 }).done).toBe(true);
    expect(questLine({ ...quest, progress: 4 }).done).toBe(true);
    expect(questLine({ ...quest, progress: 0, claimed: true }).done).toBe(true);
    expect(questLine({ ...quest, progress: 0, target: 0 }).done).toBe(false);
    expect(questLine({ ...quest, progress: -2, target: Number.NaN }).label).toBe('অগ্রগতি ০ / ০');
  });

  it('shows the title in the locale it was asked for', () => {
    expect(questLine(quest, 'bn').title).toBe('তিনটা পাঠ');
    expect(questLine(quest, 'en').title).toBe('Three lessons');
  });

  it('offers the chest only when it is claimable and not yet opened', () => {
    expect(chestState({ claimable: false, claimed: false })).toBe('waiting');
    expect(chestState({ claimable: true, claimed: false })).toBe('claim');
    expect(chestState({ claimable: true, claimed: true })).toBe('opened');
    expect(chestState({ claimable: false, claimed: true })).toBe('opened');
  });
});

describe('activeTree', () => {
  const forest = {
    activeTreeId: 'tree-1',
    totalMaturedWords: 12,
    trees: [
      { id: 'tree-1', species: 'hijol' as const, stage: 2, within: 0.4 },
      { id: 'tree-2', species: 'koroch' as const, stage: 5, within: 1 },
    ],
  };

  it('names the active tree and clamps its within-stage fraction', () => {
    expect(activeTree(forest)).toEqual({
      speciesKey: 'forest.species.hijol',
      stage: 2,
      within: 0.4,
      maturedWords: 12,
    });
    expect(activeTree({ ...forest, trees: [{ ...forest.trees[0]!, within: 1.4 }] })?.within).toBe(
      1,
    );
    expect(
      activeTree({
        ...forest,
        trees: [{ id: 'tree-1', species: 'bot', stage: 0, within: -1 }],
        totalMaturedWords: -3,
      }),
    ).toMatchObject({ speciesKey: 'forest.species.bot', within: 0, maturedWords: 0 });
  });

  it('is absent when nothing is active, or the id is not in the list', () => {
    expect(activeTree({ ...forest, activeTreeId: null })).toBeNull();
    expect(activeTree({ ...forest, activeTreeId: 'missing' })).toBeNull();
  });

  it('maps every species onto its own string', () => {
    for (const species of ['hijol', 'koroch', 'sundari', 'bot'] as const) {
      expect(
        activeTree({
          ...forest,
          trees: [{ id: 'tree-1', species, stage: 1, within: 0.2 }],
        })?.speciesKey,
      ).toBe(`forest.species.${species}`);
    }
  });
});

describe('section loading', () => {
  it('skeletons only while there is no data yet, and an error replaces the card', () => {
    expect(sectionPending(undefined, true, true)).toBe(true);
    expect(sectionPending(undefined, false, true)).toBe(true);
    expect(sectionPending({ ok: true }, true, true)).toBe(false);
    expect(sectionPending(undefined, false, false)).toBe(false);

    expect(sectionBroken(true, { ok: true })).toBe(true);
    expect(sectionBroken(false, undefined)).toBe(true);
    expect(sectionBroken(false, { ok: true })).toBe(false);
  });
});
