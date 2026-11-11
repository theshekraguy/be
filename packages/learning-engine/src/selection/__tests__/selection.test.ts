import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import {
  ROLLING_WINDOW,
  TARGET_SUCCESS,
  TIER_SHIFT_CAP,
  accuracyVerdict,
  adaptWithinSession,
  targetDifficulty,
} from '../difficultyTarget.js';
import {
  AUDIO_EVERY,
  breakTypeRuns,
  checkInterleaving,
  runLimitFeasible,
  type Interleavable,
} from '../interleave.js';
import { pCorrect } from '../../ability/irt.js';

describe('targetDifficulty — 07 §5.1', () => {
  it('inverts the 2PL, so an item at b* yields the target success', () => {
    for (const theta of [-2, -0.5, 0, 1.5]) {
      expect(pCorrect(theta, targetDifficulty(theta))).toBeCloseTo(TARGET_SUCCESS, 6);
    }
  });

  it('aims below the learner’s ability, because 85% success means easier than even', () => {
    expect(targetDifficulty(0)).toBeLessThan(0);
  });

  it('scales the offset by discrimination', () => {
    expect(targetDifficulty(0, 2)).toBeGreaterThan(targetDifficulty(0, 1));
  });
});

describe('accuracyVerdict', () => {
  it('uses the 80–88% band from 07 §5.1', () => {
    expect(accuracyVerdict(0.95)).toBe('too_easy');
    expect(accuracyVerdict(0.85)).toBe('on_target');
    expect(accuracyVerdict(0.5)).toBe('too_hard');
    expect(accuracyVerdict(C.selection.successBandLow)).toBe('on_target');
    expect(accuracyVerdict(C.selection.successBandHigh)).toBe('on_target');
  });
});

describe('adaptWithinSession — 07 §5.4', () => {
  const ok = Array(ROLLING_WINDOW).fill(true);
  const bad = Array(ROLLING_WINDOW).fill(false);

  it('waits for a full window before shifting anything', () => {
    expect(adaptWithinSession([true, true], 0, 0).tierShift).toBe(0);
  });

  it('shifts harder when the learner is sailing through', () => {
    expect(adaptWithinSession(ok, 0, 0).tierShift).toBe(1);
  });

  it('shifts easier and offers the simpler explanation when accuracy collapses', () => {
    const a = adaptWithinSession(bad, 0, 0);
    expect(a.tierShift).toBe(-1);
    expect(a.showSimplerExplanation).toBe(true);
  });

  it('never shifts more than two steps from baseline', () => {
    let shift = 0;
    for (let i = 0; i < 10; i++) shift = adaptWithinSession(ok, shift, 0).tierShift;
    expect(shift).toBe(TIER_SHIFT_CAP);

    let down = 0;
    for (let i = 0; i < 10; i++) down = adaptWithinSession(bad, down, 0).tierShift;
    expect(down).toBe(-TIER_SHIFT_CAP);
  });

  it('ends the challenge escalation after three wrong in a row', () => {
    // The last item of a session should be one the learner gets right: ending on
    // failure measurably reduces next-day return.
    expect(adaptWithinSession(ok, 0, 2).endChallengeEscalation).toBe(false);
    expect(adaptWithinSession(ok, 0, 3).endChallengeEscalation).toBe(true);
  });

  it('only looks at the last five answers', () => {
    const mostlyWrong = [...bad, ...ok];
    expect(adaptWithinSession(mostlyWrong, 0, 0).tierShift).toBe(1);
  });
});

describe('checkInterleaving — 07 §5.3', () => {
  const mk = (over: Partial<Interleavable> & { type: string }, i = 0): Interleavable => ({
    itemId: `i${i}`,
    skillId: null,
    isAudio: false,
    isProduction: false,
    isSpeaking: false,
    source: 'new',
    ...over,
  });

  it('flags three consecutive items of the same type', () => {
    const q = ['a', 'a', 'a'].map((t, i) => mk({ type: t }, i));
    expect(checkInterleaving(q).some((v) => v.rule === 'maxSameTypeRun')).toBe(true);
  });

  it('allows two in a row', () => {
    const q = ['a', 'a', 'b'].map((t, i) => mk({ type: t }, i));
    expect(checkInterleaving(q).some((v) => v.rule === 'maxSameTypeRun')).toBe(false);
  });

  it('flags two consecutive reviews on the same skill — blocked practice', () => {
    const q = [
      mk({ type: 'a', skillId: 's1', source: 'srs_due' }, 0),
      mk({ type: 'b', skillId: 's1', source: 'srs_due' }, 1),
    ];
    expect(checkInterleaving(q).some((v) => v.rule === 'noConsecutiveSameSkillReview')).toBe(true);
  });

  it('does not flag two NEW items on the same skill — that is the teaching sequence', () => {
    const q = [mk({ type: 'a', skillId: 's1' }, 0), mk({ type: 'b', skillId: 's1' }, 1)];
    expect(checkInterleaving(q).some((v) => v.rule === 'noConsecutiveSameSkillReview')).toBe(false);
  });

  it('requires an audio item every six — listening must not be optional', () => {
    const silent = Array.from({ length: AUDIO_EVERY }, (_, i) => mk({ type: `t${i}` }, i));
    expect(checkInterleaving(silent).some((v) => v.rule === 'audioEverySix')).toBe(true);

    const withAudio = silent.map((q, i) => (i === 2 ? { ...q, isAudio: true } : q));
    expect(checkInterleaving(withAudio).some((v) => v.rule === 'audioEverySix')).toBe(false);
  });

  it('requires a production item every five — recognition-only is the criticism', () => {
    const recognition = Array.from({ length: 5 }, (_, i) => mk({ type: `t${i}` }, i));
    expect(checkInterleaving(recognition).some((v) => v.rule === 'productionEveryFive')).toBe(true);
  });

  it('keeps speaking off the first and last slot', () => {
    const first = [mk({ type: 'a', isSpeaking: true }, 0), mk({ type: 'b' }, 1)];
    expect(checkInterleaving(first).some((v) => v.rule === 'speakingNotFirst')).toBe(true);

    const last = [mk({ type: 'a' }, 0), mk({ type: 'b', isSpeaking: true }, 1)];
    expect(checkInterleaving(last).some((v) => v.rule === 'speakingNotLast')).toBe(true);
  });

  it('passes an empty queue rather than reporting nonsense', () => {
    expect(checkInterleaving([])).toEqual([]);
  });
});

describe('breakTypeRuns', () => {
  const mk = (type: string, i: number): Interleavable => ({
    itemId: `i${i}`,
    type,
    skillId: null,
    isAudio: false,
    isProduction: false,
    isSpeaking: false,
    source: 'new',
  });

  it('repairs the case that defeated earliest-fit selection', () => {
    // 6 + 5 + 1: taking the earliest fitting item spends the scarce separators early
    // and strands the five at the end in an unbreakable run.
    const types = ['a', 'a', 'a', 'a', 'a', 'a', 'b', 'b', 'c', 'b', 'b', 'b'];
    expect(runLimitFeasible(types)).toBe(true);
    const repaired = breakTypeRuns(types.map(mk));
    expect(checkInterleaving(repaired).filter((v) => v.rule === 'maxSameTypeRun')).toEqual([]);
  });

  it('leaves an already-valid queue in its original order', () => {
    // 02 §5.1's item ordering is a teaching sequence, not a shuffle.
    const types = ['a', 'b', 'c', 'a', 'b', 'c'];
    const q = types.map(mk);
    expect(breakTypeRuns(q).map((x) => x.itemId)).toEqual(q.map((x) => x.itemId));
  });

  it('returns a single-type queue unchanged rather than pretending to fix it', () => {
    const q = ['a', 'a', 'a', 'a'].map(mk);
    expect(breakTypeRuns(q)).toHaveLength(4);
    expect(runLimitFeasible(['a', 'a', 'a', 'a'])).toBe(false);
  });

  it('handles the empty queue', () => {
    expect(breakTypeRuns([])).toEqual([]);
  });
});

describe('runLimitFeasible', () => {
  it('is true when there are enough separators and false when there are not', () => {
    expect(runLimitFeasible([])).toBe(true);
    expect(runLimitFeasible(['a', 'a'])).toBe(true);
    expect(runLimitFeasible(['a', 'a', 'a'])).toBe(false);
    expect(runLimitFeasible(['a', 'a', 'a', 'b'])).toBe(true);
    expect(runLimitFeasible(['a', 'a', 'a', 'a', 'a', 'b'])).toBe(false);
  });
});
