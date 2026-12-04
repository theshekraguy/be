import { beforeAll, describe, expect, it } from 'vitest';
import {
  createDb,
  ensureMonthlyPartitions,
  inspectDevicePush,
  inspectPushSends,
  recordPush,
  seedMvp,
  seedPushDevice,
  seedPushLearner,
  seedPushSend,
  seedReviewCard,
  seedTreeGrowth,
  type Database,
  type PushLearnerSeed,
  type SeededPushLearner,
} from '@boro/db';
import { createFakePushSender, type FakePushSender } from '@boro/push';
import { PushData } from '@boro/schemas';
import { gatePush } from '@boro/learning-engine';
import { dispatchPushes } from '../modules/jobs/pushDispatch.js';

/**
 * The `push-dispatch` job (T-055a, `03 NT-1`/`NT-2`/`NT-4`/`NT-5`, `05 §12`, P117)
 * against a real Postgres, a fake clock and a fake Expo: what is sent and when, in the
 * learner's own zone; a re-run of a slot sends once; the central cap, quiet hours and
 * opt-outs suppress and say why; a dead token is pruned; an outage is recorded, not retried.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('push-dispatch.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const DHAKA = 360;
/** `HH:MM` local on 2026-12-10 in a zone, as a UTC instant. */
const at = (hhmm: string, tz = DHAKA, day = '2026-12-10'): number =>
  Date.parse(`${day}T${hhmm}:00Z`) - tz * 60_000;

describeDb('push-dispatch job', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
    await ensureMonthlyPartitions(db, new Date(at('12:00')));
  }, 60_000);

  type Fixture = SeededPushLearner;

  /** A learner with one token-holding device, active yesterday on a 5-day streak. */
  const learner = (o: PushLearnerSeed = {}): Promise<Fixture> =>
    seedPushLearner(db, {
      lastActiveDate: '2026-12-09',
      seenAt: new Date(at('09:00')).toISOString(),
      ...o,
    });

  const sendsOf = (userId: string) => inspectPushSends(db, userId);

  const to = (fake: FakePushSender, f: Fixture) => fake.sent.filter((m) => m.to === f.token);

  it('sends the practice reminder at 19:00 Dhaka, in Bangla, with a deep link and the send id', async () => {
    const fake = createFakePushSender();
    const l = await learner();
    await dispatchPushes(db, fake, at('18:50'));
    expect(to(fake, l)).toEqual([]);

    await dispatchPushes(db, fake, at('19:05'));
    const [msg, ...more] = to(fake, l);
    expect(more).toEqual([]);
    expect(msg?.title).toBe('আজকের পাঠ');
    expect(msg?.body).toMatch(/পাঠ/);
    const data = PushData.parse(msg?.data);
    expect(data).toMatchObject({ url: '/', templateKey: 'practice' });

    const rows = await sendsOf(l.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: data.analyticsId,
      category: 'practice',
      dedupeKey: 'reminder:2026-12-10',
      status: 'sent',
      suppressReason: null,
      providerRef: expect.stringMatching(/^fake-ticket-/),
    });
  });

  it('is idempotent per slot: the same tick twice, and every later tick in the window, send once', async () => {
    const fake = createFakePushSender();
    const l = await learner();
    await dispatchPushes(db, fake, at('19:05'));
    await dispatchPushes(db, fake, at('19:05'));
    await dispatchPushes(db, fake, at('19:20'));
    await dispatchPushes(db, fake, at('19:50'));
    expect(to(fake, l)).toHaveLength(1);
    expect(await sendsOf(l.id)).toHaveLength(1);
  });

  it('records concurrent runs of one slot once', async () => {
    const fake = createFakePushSender();
    const l = await learner();
    await Promise.all([
      dispatchPushes(db, fake, at('19:05')),
      dispatchPushes(db, fake, at('19:05')),
      dispatchPushes(db, fake, at('19:05')),
    ]);
    expect(to(fake, l)).toHaveLength(1);
    expect(await sendsOf(l.id)).toHaveLength(1);
  });

  it('serialises racing decisions per learner: one row per dedupe key, and never past the cap', async () => {
    const l = await learner();
    const nowIso = new Date(at('19:05')).toISOString();
    const push = (dedupeKey: string) =>
      recordPush(
        db,
        {
          userId: l.id,
          category: 'practice',
          templateKey: 'practice',
          variant: null,
          dedupeKey,
          payload: {},
          nowIso,
          dayStartIso: new Date(at('00:00')).toISOString(),
          categorySinceIso: null,
        },
        (counts) =>
          gatePush({
            category: 'practice',
            enabled: true,
            minute: 19 * 60 + 5,
            quietHours: null,
            ...counts,
          }),
      );
    const same = await Promise.all(Array.from({ length: 8 }, () => push('race:same')));
    expect(same.filter((r) => r.kind === 'recorded')).toHaveLength(1);
    const distinct = await Promise.all(Array.from({ length: 6 }, (_, i) => push(`race:${i}`)));
    const sent = distinct.filter((r) => r.kind === 'recorded' && r.decision.send);
    // One was already queued by the first race: one more fits under the cap of 2.
    expect(sent).toHaveLength(1);
    expect((await sendsOf(l.id)).filter((r) => r.status === 'queued')).toHaveLength(2);
  });

  it("uses the learner's reminder time, in their own zone, and English when that is their language", async () => {
    const fake = createFakePushSender();
    const west = -300;
    const l = await learner({ tzOffsetMinutes: west, reminderTime: '07:30', uiLocale: 'en' });
    // 19:05 in Dhaka is 08:05 at UTC−5: inside a 07:30 slot there, so ask at 07:15 instead.
    await dispatchPushes(db, fake, at('07:15', west));
    expect(to(fake, l)).toEqual([]);
    await dispatchPushes(db, fake, at('07:35', west));
    expect(to(fake, l).map((m) => m.title)).toEqual(["Today's lesson"]);
    expect((await sendsOf(l.id))[0]?.dedupeKey).toBe('reminder:2026-12-10');
  });

  it('does not remind a learner who has already practised today', async () => {
    const fake = createFakePushSender();
    const l = await learner({ lastActiveDate: '2026-12-10' });
    await dispatchPushes(db, fake, at('19:05'));
    expect(to(fake, l)).toEqual([]);
    expect(await sendsOf(l.id)).toEqual([]);
  });

  it('warns a streak of 3+ at 20:30 local, with Bangla numerals when chosen', async () => {
    const fake = createFakePushSender();
    const l = await learner({ streak: 12, numerals: 'bengali', reminderTime: '08:00' });
    await dispatchPushes(db, fake, at('20:30'));
    expect(to(fake, l).map((m) => [m.title, m.body])).toEqual([
      ['১২ দিনের স্ট্রিক', '৫ মিনিট পেলে স্ট্রিক বাঁচে।'],
    ]);
    expect((await sendsOf(l.id)).map((r) => r.dedupeKey)).toEqual(['streak_risk:2026-12-10']);
  });

  it('sends reviews due instead of the reminder when 20 cards wait and none were reviewed for 2 days', async () => {
    const fake = createFakePushSender();
    const l = await learner();
    const due = new Date(at('08:00')).toISOString();
    const reviewed = new Date(at('08:00', DHAKA, '2026-12-07')).toISOString();
    for (let i = 0; i < 20; i++) {
      await seedReviewCard(db, {
        userId: l.id,
        phoneme: `p${i}`,
        state: 'review',
        dueAt: due,
        lastReviewAt: reviewed,
      });
    }
    await dispatchPushes(db, fake, at('19:05'));
    const [msg] = to(fake, l);
    expect(msg?.body).toMatch(/^20টা শব্দ/);
    expect(PushData.parse(msg?.data)).toMatchObject({ url: '/review', templateKey: 'reviews_due' });
    expect((await sendsOf(l.id))[0]).toMatchObject({ category: 'reviews', status: 'sent' });
  });

  it('announces a tree stage-up once, with the species in the learner language', async () => {
    const fake = createFakePushSender();
    const l = await learner({ reminderTime: '08:00' });
    const treeId = await seedTreeGrowth(db, {
      userId: l.id,
      species: 'hijol',
      gp: 70,
      stage: 1,
      amount: 20,
      localDate: '2026-12-10',
      createdAt: new Date(at('15:50')).toISOString(),
    });
    const tree = { id: treeId };
    await dispatchPushes(db, fake, at('16:00'));
    await dispatchPushes(db, fake, at('16:15'));
    expect(to(fake, l).map((m) => m.body)).toEqual(['তোমার হিজল গাছ এখন ধাপ 1-এ পৌঁছেছে!']);
    expect(PushData.parse(to(fake, l)[0]?.data).url).toBe(`/forest/${tree?.id}`);
    expect((await sendsOf(l.id)).map((r) => r.dedupeKey)).toEqual([`tree_stage:${tree?.id}:1`]);
  });

  it('caps at 2 pushes a local day, every category together, and records why', async () => {
    const fake = createFakePushSender();
    const l = await learner({ reminderTime: '20:15' });
    // Two pushes already today (sent at 10:00 and 12:00 local).
    for (const hhmm of ['10:00', '12:00']) {
      await seedPushSend(db, {
        userId: l.id,
        category: 'tree',
        templateKey: 'tree_stage',
        dedupeKey: `seed:${hhmm}`,
        status: 'sent',
        createdAt: new Date(at(hhmm)).toISOString(),
      });
    }
    await dispatchPushes(db, fake, at('20:30'));
    expect(to(fake, l)).toEqual([]);
    const rows = (await sendsOf(l.id)).filter((r) => !r.dedupeKey?.startsWith('seed:'));
    expect(rows.map((r) => [r.templateKey, r.status, r.suppressReason])).toEqual([
      ['streak_risk', 'suppressed', 'cap'],
      ['practice', 'suppressed', 'cap'],
    ]);
  });

  it('counts only today: two pushes yesterday do not hold back tonight', async () => {
    const fake = createFakePushSender();
    const l = await learner();
    for (const hhmm of ['19:00', '20:30']) {
      await seedPushSend(db, {
        userId: l.id,
        category: 'practice',
        templateKey: 'practice',
        dedupeKey: `seed:${hhmm}`,
        status: 'sent',
        createdAt: new Date(at(hhmm, DHAKA, '2026-12-09')).toISOString(),
      });
    }
    await dispatchPushes(db, fake, at('19:05'));
    expect(to(fake, l)).toHaveLength(1);
  });

  it("holds a push inside the learner's quiet hours, once, and never sends it", async () => {
    const fake = createFakePushSender();
    const l = await learner({ reminderTime: '23:00', quietHours: { startHour: 22, endHour: 7 } });
    await dispatchPushes(db, fake, at('23:05'));
    await dispatchPushes(db, fake, at('23:35'));
    await dispatchPushes(db, fake, at('00:10', DHAKA, '2026-12-11'));
    expect(to(fake, l)).toEqual([]);
    expect((await sendsOf(l.id)).map((r) => [r.dedupeKey, r.status, r.suppressReason])).toEqual([
      ['reminder:2026-12-10', 'suppressed', 'quiet_hours'],
    ]);
  });

  it('never sends a category the learner turned off', async () => {
    const fake = createFakePushSender();
    const l = await learner({ prefs: { practice: false, streak: false } });
    await dispatchPushes(db, fake, at('19:05'));
    await dispatchPushes(db, fake, at('20:30'));
    expect(to(fake, l)).toEqual([]);
    expect((await sendsOf(l.id)).map((r) => [r.category, r.suppressReason])).toEqual([
      ['practice', 'preference'],
      ['streak', 'preference'],
    ]);
  });

  it('prunes a token Expo calls DeviceNotRegistered, and stops targeting it', async () => {
    const fake = createFakePushSender();
    const l = await learner();
    fake.deadTokens.add(l.token);
    await dispatchPushes(db, fake, at('19:05'));
    expect((await inspectDevicePush(db, l.deviceId))?.valid).toBe(false);
    expect((await sendsOf(l.id))[0]).toMatchObject({
      status: 'failed',
      providerRef: 'DeviceNotRegistered',
    });

    fake.deadTokens.delete(l.token);
    await dispatchPushes(db, fake, at('20:30'));
    expect(to(fake, l)).toEqual([]);
    expect(await sendsOf(l.id)).toHaveLength(1);
  });

  it('records an Expo outage as failed and does not resend it on the next tick', async () => {
    const fake = createFakePushSender();
    const l = await learner();
    fake.down = true;
    await dispatchPushes(db, fake, at('19:05'));
    fake.down = false;
    await dispatchPushes(db, fake, at('19:20'));
    expect(to(fake, l)).toEqual([]);
    const rows = await sendsOf(l.id);
    expect(rows.map((r) => [r.status, r.providerRef])).toEqual([['failed', 'unavailable']]);
    // A failed push did not use up the day's cap: the streak warning still goes out.
    await dispatchPushes(db, fake, at('20:30'));
    expect(to(fake, l).map((m) => PushData.parse(m.data).templateKey)).toEqual(['streak_risk']);
  });

  it('sends one push to every device with a live token, as one row', async () => {
    const fake = createFakePushSender();
    const l = await learner();
    const { token: second } = await seedPushDevice(db, l.id, { tzOffsetMinutes: DHAKA });
    await dispatchPushes(db, fake, at('19:05'));
    expect(fake.sent.filter((m) => m.to === l.token || m.to === second)).toHaveLength(2);
    const rows = await sendsOf(l.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.providerRef?.split(',')).toHaveLength(2);
  });

  it('never targets a deleted account', async () => {
    const fake = createFakePushSender();
    const l = await learner({ deleted: true });
    await dispatchPushes(db, fake, at('19:05'));
    expect(to(fake, l)).toEqual([]);
  });
});
