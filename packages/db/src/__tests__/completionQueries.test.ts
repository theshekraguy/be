import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import { seedCheckpointUnit } from '../seed/checkpoint.js';
import { createLessonSession, findOrCreateCard, recordReview } from '../queries/learn.js';
import {
  completeLessonSession,
  learnerGpBySource,
  learnerRewardTotals,
  type CompleteLessonArgs,
  type CompletionState,
  type CompletionWrites,
} from '../queries/completion.js';

/**
 * `completeLessonSession` against a REAL Postgres; skips loudly without one.
 *
 * The decisions are the engine's and are tested there. What only a database can
 * show: the claim admits one completion, a throw inside `decide` rolls the claim
 * back, the append-only triggers accept every ledger row, the first tree is planted,
 * a word joins exactly one journal, and every rollup equals its ledger.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;

if (DATABASE_URL === undefined) {
  console.warn('completionQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const TODAY = '2026-11-18';
const AT = '2026-11-18T06:00:00.000Z';

/** A fixed decision: the amounts are the engine's business, not this suite's. */
function writes(state: CompletionState, over: Partial<CompletionWrites> = {}): CompletionWrites {
  return {
    xpRows: [
      { source: 'lesson', amount: 17 },
      { source: 'perfect', amount: 10 },
    ],
    xpTotal: 27,
    goalXp: state.day.goalXp,
    goalMet: false,
    streak: {
      currentLength: 1,
      longestLength: 1,
      lastActiveDate: TODAY,
      freezesHeld: 0,
      brokenAt: null,
      repairAvailableUntil: null,
      previousLengthForRepair: null,
      events: [{ kind: 'extended' }],
    },
    gpRows: [
      { source: 'lesson', amount: 8, cappedFrom: null },
      { source: 'word_matured', amount: 12 * state.newlyMatured.length, cappedFrom: null },
    ].filter((r) => r.amount > 0),
    tree: {
      gpAfter: state.tree.gp + 8 + 12 * state.newlyMatured.length,
      stageAfter: 0,
      stagesReached: [],
      completedNow: false,
    },
    pearlRows: [{ reason: 'lesson', amount: 4 }],
    maxCombo: 1,
    accuracy: 1,
    ...over,
  };
}

describeDb('completion queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  async function sessionFor(userId: string): Promise<string> {
    const s = await createLessonSession(db, {
      userId,
      lessonId: SEED_IDS.completableLesson,
      lessonVersion: 1,
      mode: 'normal',
      itemCount: 1,
      srsInjected: 0,
      startedAt: AT,
      clientTzOffsetMinutes: 360,
    });
    return s.id;
  }

  /** One review in the session, optionally maturing the card on it. */
  async function answer(userId: string, sessionId: string, matures: boolean): Promise<void> {
    const card = await findOrCreateCard(
      db,
      {
        userId,
        targetType: 'word_sense',
        wordSenseId: SEED_IDS.sense,
        skillId: null,
        direction: 'recognition',
      },
      AT,
    );
    await recordReview(
      db,
      {
        cardId: card.id,
        userId,
        rating: 3,
        stateBefore: card.state,
        stabilityBefore: card.stability,
        difficultyBefore: card.difficulty,
        stabilityAfter: 30,
        difficultyAfter: 5,
        elapsedDays: 0,
        scheduledDays: matures ? 25 : 1,
        dueAfter: '2026-12-13T06:00:00.000Z',
        elapsedMs: 2000,
        exerciseId: SEED_IDS.completableExercise,
        sessionId,
        reviewedAt: AT,
        idempotencyKey: null,
      },
      {
        state: 'review',
        stability: 30,
        difficulty: 5,
        dueAt: '2026-12-13T06:00:00.000Z',
        lastReviewAt: AT,
        reps: 1,
        lapses: 0,
        elapsedDays: 0,
        scheduledDays: matures ? 25 : 1,
        learningSteps: 0,
        maturedNow: matures,
      },
    );
  }

  function args(
    userId: string,
    sessionId: string,
    over: Partial<CompleteLessonArgs> = {},
  ): CompleteLessonArgs {
    return {
      userId,
      sessionId,
      completedAt: AT,
      localDate: TODAY,
      tzOffsetMinutes: 360,
      idempotencyKey: randomUUID(),
      newTreeSpecies: 'hijol',
      defaultGoalXp: 50,
      decide: (state) => writes(state),
      ...over,
    };
  }

  it('plants the first tree and appends every ledger, each equal to its rollup', async () => {
    const userId = await seedLearner(db, randomUUID());
    const sessionId = await sessionFor(userId);
    await answer(userId, sessionId, false);

    const out = await completeLessonSession(db, args(userId, sessionId));
    expect(out.kind).toBe('completed');
    if (out.kind !== 'completed') return;
    expect(out.state.tree.gp).toBe(0);
    expect(out.state.ratings).toEqual([3]);
    expect(out.state.itemsAnsweredCorrectly).toBe(1);
    expect(out.state.day).toMatchObject({ xp: 0, lessons: 0, gpAwarded: 0, goalXp: 50 });

    expect(await learnerRewardTotals(db, userId)).toEqual({
      xpEvents: 27,
      xpTotal: 27,
      xpDaily: 27,
      gpEvents: 8,
      treeGp: 8,
      pearlTransactions: 4,
      walletPearls: 4,
      streakLength: 1,
      journalWords: 0,
    });
  });

  it('loads a checkpoint: its items, the unit teaching lessons, and whether its GP was paid (GQ25)', async () => {
    const fx = await seedCheckpointUnit(db, { unitId: SEED_IDS.unit });
    const userId = await seedLearner(db, randomUUID());
    const open = async (): Promise<string> =>
      (
        await createLessonSession(db, {
          userId,
          lessonId: fx.checkpointId,
          lessonVersion: 1,
          mode: 'normal',
          itemCount: fx.itemIds.length,
          srsInjected: 0,
          startedAt: AT,
          clientTzOffsetMinutes: 360,
        })
      ).id;

    let seen: CompletionState | null = null;
    const first = await completeLessonSession(
      db,
      args(userId, await open(), {
        decide: (state) => {
          seen = state;
          // Pay the checkpoint GP, as a first pass would.
          return writes(state, {
            gpRows: [{ source: 'checkpoint', amount: 15, cappedFrom: null }],
            tree: {
              gpAfter: state.tree.gp + 15,
              stageAfter: 0,
              stagesReached: [],
              completedNow: false,
            },
          });
        },
      }),
    );
    expect(first.kind).toBe('completed');
    const cp = (seen as CompletionState | null)?.checkpoint;
    expect(cp?.itemIds).toEqual(fx.itemIds);
    expect(cp?.paidBefore).toBe(false);
    const covers = new Map(cp?.candidates.map((c) => [c.lessonId, c.coversItemIds]));
    expect(covers.get(fx.teachA)).toEqual(fx.itemIds.slice(0, 2));
    expect(covers.get(fx.teachB)).toEqual(fx.itemIds.slice(2, 3));
    expect(covers.get(fx.teachC)).toEqual(fx.itemIds.slice(3, 4));
    expect((await learnerGpBySource(db, userId))['checkpoint']).toBe(15);

    // A later session of the same checkpoint sees the payment in the ledger.
    let again: CompletionState | null = null;
    await completeLessonSession(
      db,
      args(userId, await open(), {
        decide: (state) => {
          again = state;
          return writes(state);
        },
      }),
    );
    expect((again as CompletionState | null)?.checkpoint?.paidBefore).toBe(true);
  });

  it('loads no checkpoint for an ordinary lesson', async () => {
    const userId = await seedLearner(db, randomUUID());
    const sessionId = await sessionFor(userId);
    await answer(userId, sessionId, false);
    const out = await completeLessonSession(db, args(userId, sessionId));
    expect(out.kind === 'completed' ? out.state.checkpoint : 'not completed').toBeNull();
  });

  it('admits exactly one completion of a session', async () => {
    const userId = await seedLearner(db, randomUUID());
    const sessionId = await sessionFor(userId);
    await answer(userId, sessionId, false);
    await completeLessonSession(db, args(userId, sessionId));
    const again = await completeLessonSession(db, args(userId, sessionId));
    expect(again.kind).toBe('already_complete');
    expect((await learnerRewardTotals(db, userId)).xpEvents).toBe(27);
  });

  it('says not_found for a session that is not this learner’s', async () => {
    const owner = await seedLearner(db, randomUUID());
    const sessionId = await sessionFor(owner);
    const other = await seedLearner(db, randomUUID());
    expect((await completeLessonSession(db, args(other, sessionId))).kind).toBe('not_found');
  });

  it('rolls the claim back when decide throws, so the session stays completable', async () => {
    const userId = await seedLearner(db, randomUUID());
    const sessionId = await sessionFor(userId);
    await expect(
      completeLessonSession(
        db,
        args(userId, sessionId, {
          decide: () => {
            throw new Error('not every item answered');
          },
        }),
      ),
    ).rejects.toThrow('not every item answered');
    expect((await learnerRewardTotals(db, userId)).xpEvents).toBe(0);

    await answer(userId, sessionId, false);
    expect((await completeLessonSession(db, args(userId, sessionId))).kind).toBe('completed');
  });

  it('puts a word that matured in the session into the journal once, ever', async () => {
    const userId = await seedLearner(db, randomUUID());
    const first = await sessionFor(userId);
    await answer(userId, first, true);
    const out = await completeLessonSession(db, args(userId, first));
    if (out.kind !== 'completed') throw new Error(out.kind);
    expect(out.state.newlyMatured.map((m) => m.wordId)).toEqual([SEED_IDS.word]);
    expect((await learnerRewardTotals(db, userId)).journalWords).toBe(1);

    // The same word again in a later session is not a new word.
    const second = await sessionFor(userId);
    await answer(userId, second, false);
    const later = await completeLessonSession(db, args(userId, second));
    if (later.kind !== 'completed') throw new Error(later.kind);
    expect(later.state.newlyMatured).toEqual([]);
    const totals = await learnerRewardTotals(db, userId);
    expect(totals.journalWords).toBe(1);
    expect(totals.treeGp).toBe(totals.gpEvents);
  });

  it('reads the day back: a second lesson sees the first one’s XP and GP', async () => {
    const userId = await seedLearner(db, randomUUID());
    const a = await sessionFor(userId);
    await answer(userId, a, false);
    await completeLessonSession(db, args(userId, a));

    const b = await sessionFor(userId);
    await answer(userId, b, false);
    const out = await completeLessonSession(db, args(userId, b));
    if (out.kind !== 'completed') throw new Error(out.kind);
    expect(out.state.day).toMatchObject({ xp: 27, lessons: 1, gpAwarded: 8 });
    expect(out.state.streak).toMatchObject({ currentLength: 1, lastActiveDate: TODAY });
    expect(out.state.pearls).toBe(4);
  });

  it('stores the length a repair restores (DBQ8)', async () => {
    const userId = await seedLearner(db, randomUUID());
    const sessionId = await sessionFor(userId);
    await answer(userId, sessionId, false);
    await completeLessonSession(
      db,
      args(userId, sessionId, {
        decide: (state) =>
          writes(state, {
            streak: {
              currentLength: 1,
              longestLength: 12,
              lastActiveDate: TODAY,
              freezesHeld: 0,
              brokenAt: '2026-11-18T00:00:00.000Z',
              repairAvailableUntil: '2026-11-20T06:00:00.000Z',
              previousLengthForRepair: 12,
              events: [{ kind: 'broken' }],
            },
          }),
      }),
    );

    const next = await sessionFor(userId);
    await answer(userId, next, false);
    const out = await completeLessonSession(db, args(userId, next));
    if (out.kind !== 'completed') throw new Error(out.kind);
    expect(out.state.streak.previousLengthForRepair).toBe(12);
    expect(out.state.streak.brokenAt).not.toBeNull();
  });
});
