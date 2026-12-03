import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import type { ProgressResponse } from '@boro/schemas';
import {
  activeTree,
  chestState,
  continueState,
  dueState,
  goalFraction,
  heroLesson,
  questLine,
  questProgressLabel,
  rankProps,
  sectionBroken,
  sectionPending,
  sectionView,
  showQuestsCard,
  showStreakHint,
  streakFlame,
} from '../state';

const bnDigits = createTranslator('bn', true);
const bnLatin = createTranslator('bn', false);
const en = createTranslator('en', false);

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

function level(
  opts: {
    readonly band?: ProgressResponse['level']['band'];
    readonly subLevel?: number;
    readonly rank?: ProgressResponse['level']['rank']['rank'];
    readonly pips?: number;
    readonly nameKey?: ProgressResponse['level']['rank']['nameKey'];
  } = {},
): ProgressResponse['level'] {
  return {
    band: opts.band ?? 'beginner',
    subLevel: opts.subLevel ?? 1,
    thetaOverall: 0,
    rank: {
      rank: opts.rank ?? 1,
      nameKey: opts.nameKey ?? 'rank.jatka',
      pips: opts.pips ?? 1,
      pipsOf: 5,
    },
  };
}

describe('rankProps', () => {
  it('passes through the rank and the pips the server sent', () => {
    expect(rankProps(level({ rank: 1, pips: 1 }))).toEqual({ rank: 1, pips: 1 });
    expect(rankProps(level({ rank: 2, pips: 2 }))).toEqual({ rank: 2, pips: 2 });
    expect(rankProps(level({ rank: 3, pips: 4 }))).toEqual({ rank: 3, pips: 4 });
    expect(rankProps(level({ rank: 4, pips: 5 }))).toEqual({ rank: 4, pips: 5 });
  });

  it('does not derive a rank from the band, the sub-level, or the name key', () => {
    // Beginner 1 is জাটকা (1) if anyone recomputed it. Advanced is বড় ইলিশ (4).
    expect(
      rankProps(level({ band: 'beginner', subLevel: 1, rank: 4, pips: 5, nameKey: 'rank.jatka' })),
    ).toEqual({ rank: 4, pips: 5 });
    expect(
      rankProps(level({ band: 'advanced', subLevel: 5, rank: 1, pips: 2, nameKey: 'rank.boro' })),
    ).toEqual({ rank: 1, pips: 2 });
    expect(rankProps(level({ band: 'medium', subLevel: 3, rank: 2, pips: 3 }))).toEqual({
      rank: 2,
      pips: 3,
    });
  });

  it('narrows a pip count outside 1..5 to the smallest pip', () => {
    expect(rankProps(level({ pips: 2 })).pips).toBe(2);
    expect(rankProps(level({ pips: 0 })).pips).toBe(1);
    expect(rankProps(level({ pips: 6 })).pips).toBe(1);
    expect(rankProps(level({ pips: 1.5 })).pips).toBe(1);
    expect(rankProps(level({ pips: -4 })).pips).toBe(1);
    expect(rankProps(level({ pips: Number.NaN })).pips).toBe(1);
    expect(rankProps(level({ pips: Number.POSITIVE_INFINITY })).pips).toBe(1);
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

describe('showQuestsCard', () => {
  it('is absent when there are no quests', () => {
    expect(showQuestsCard([])).toBe(false);
    expect(showQuestsCard([quest])).toBe(true);
    const screen = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../../app/(tabs)/index.tsx'),
      'utf8',
    );
    expect(screen).toContain('showQuestsCard(data.quests)');
  });
});

describe('quests', () => {
  it('labels progress with Bangla digits and marks a reached target done', () => {
    expect(questProgressLabel(1, 3, bnDigits)).toBe('অগ্রগতি ১ / ৩');
    expect(questLine(quest, bnDigits).done).toBe(false);
    expect(questLine({ ...quest, progress: 3 }, bnDigits).done).toBe(true);
    expect(questLine({ ...quest, progress: 4 }, bnDigits).done).toBe(true);
    expect(questLine({ ...quest, progress: 0, claimed: true }, bnDigits).done).toBe(true);
    expect(questLine({ ...quest, progress: 0, target: 0 }, bnDigits).done).toBe(false);
    expect(questLine({ ...quest, progress: -2, target: Number.NaN }, bnDigits).label).toBe(
      'অগ্রগতি ০ / ০',
    );
  });

  it('shows the title in the locale it was asked for', () => {
    expect(questLine(quest, bnDigits).title).toBe('তিনটা পাঠ');
    expect(questLine(quest, en).title).toBe('Three lessons');
  });

  it('follows the translator for numerals, and does not read DEFAULT_LOCALE', () => {
    expect(questProgressLabel(1, 3, bnLatin)).toBe('অগ্রগতি 1 / 3');
    expect(questProgressLabel(1, 3, en)).toBe('Progress 1 / 3');
    expect(questLine(quest, bnLatin).label).toBe('অগ্রগতি 1 / 3');
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../state.ts'),
      'utf8',
    );
    expect(source).not.toContain('DEFAULT_LOCALE');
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
      { id: 'tree-1', species: 'hijol' as const, stage: 2, within: 0.4, vigour: 80 },
      { id: 'tree-2', species: 'koroch' as const, stage: 5, within: 1, vigour: 100 },
    ],
  };

  it('names the active tree and clamps its within-stage fraction', () => {
    expect(activeTree(forest)).toEqual({
      species: 'hijol',
      speciesKey: 'forest.species.hijol',
      stage: 2,
      within: 0.4,
      vigour: 80,
      maturedWords: 12,
    });
    expect(activeTree({ ...forest, trees: [{ ...forest.trees[0]!, within: 1.4 }] })?.within).toBe(
      1,
    );
    expect(
      activeTree({
        ...forest,
        trees: [{ id: 'tree-1', species: 'bot', stage: 0, within: -1, vigour: 100 }],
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
          trees: [{ id: 'tree-1', species, stage: 1, within: 0.2, vigour: 100 }],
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

describe('sectionView (04 §6.11 — one offline voice)', () => {
  it('keeps data on screen whatever the refetch did', () => {
    expect(
      sectionView({ hasData: true, isPending: false, isError: true, networkFailure: true }),
    ).toBe('data');
    expect(
      sectionView({ hasData: true, isPending: false, isError: true, networkFailure: false }),
    ).toBe('data');
  });
  it('keeps the skeleton offline and while loading', () => {
    expect(
      sectionView({ hasData: false, isPending: true, isError: false, networkFailure: false }),
    ).toBe('skeleton');
    expect(
      sectionView({ hasData: false, isPending: false, isError: true, networkFailure: true }),
    ).toBe('skeleton');
  });
  it('shows its own error card only for a server error with nothing loaded', () => {
    expect(
      sectionView({ hasData: false, isPending: false, isError: true, networkFailure: false }),
    ).toBe('error');
  });
});

describe('heroLesson (04 §6.8)', () => {
  const t = (bn: string): { bn: string; en: string } => ({ bn, en: bn });
  const path = {
    units: [
      {
        title: t('U1'),
        lessons: [
          { id: 'a', title: t('A') },
          { id: 'b', title: t('B') },
        ],
      },
      {
        title: t('U2'),
        lessons: [
          { id: 'c', title: t('C') },
          { id: 'd', title: null },
          { id: 'e', title: t('E') },
          { id: 'f', title: t('F') },
        ],
      },
    ],
  };
  it('names the unit and lesson and previews up to three nodes', () => {
    expect(heroLesson(path, 'c')).toEqual({
      unitTitle: t('U2'),
      unitNumber: 2,
      lessonTitle: t('C'),
      position: 1,
      count: 4,
      upcoming: ['next', 'later', 'later'],
    });
    expect(heroLesson(path, 'b')?.upcoming).toEqual(['next']);
    expect(heroLesson(path, 'b')?.unitNumber).toBe(1);
    expect(heroLesson(path, 'd')?.lessonTitle).toBeNull();
  });
  it('is null without a path, without a next lesson, or for an unknown id', () => {
    expect(heroLesson(undefined, 'c')).toBeNull();
    expect(heroLesson(path, null)).toBeNull();
    expect(heroLesson(path, 'zz')).toBeNull();
  });
});
