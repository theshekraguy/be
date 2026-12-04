import { Logger } from '@nestjs/common';
import {
  countRecentPushes,
  finishPush,
  invalidatePushTokens,
  listPushPrefs,
  listPushTargets,
  listReviewSummaries,
  listTreeGrowth,
  recordPush,
  type Database,
  type PushTarget,
  type ReviewSummary,
  type TreeGrowthRow,
} from '@boro/db';
import {
  C,
  SPECIES_ORDER,
  categoryCap,
  gatePush,
  localDate,
  minuteOfDay,
  pushPrefsWithDefaults,
  slotCandidates,
  stageUpCandidates,
  startOfLocalDayUtc,
  type PushCandidate,
  type Species,
} from '@boro/learning-engine';
import type { PushData } from '@boro/schemas';
import type { PushSender } from '@boro/push';
import { pushLocale, renderPush } from '../notify/pushCopy.js';

/** Learners per batch, as `tree-wilt`: one `IN (…)` list per read. */
const BATCH = 500;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

const logger = new Logger('push');

const isSpecies = (s: string): s is Species => (SPECIES_ORDER as readonly string[]).includes(s);

/**
 * The `push-dispatch` job (T-055a, `03 NT-1`/`NT-2`/`NT-4`/`NT-5`, `05 §12`, P117, P118): for
 * every learner with a live push token, ask the engine what is due now, run each through
 * the central pipeline under the learner's lock, and send what passes.
 *
 * Idempotent per slot: every candidate has a dedupe key (`reminder:<day>`,
 * `streak_risk:<day>`, `tree_stage:<tree>:<stage>`) and a key already recorded is skipped
 * without a new row, so a second run of the same tick — or a second instance — sends
 * nothing more. A push is recorded BEFORE the vendor is called; if the process dies
 * between the two, the row stays `queued` and the push is lost rather than doubled.
 *
 * "Today" and "now" are the device's CURRENT offset: these are rules about the present
 * instant, not a past day (CLAUDE.md §5).
 *
 * Returns how many pushes Expo accepted.
 */
export async function dispatchPushes(
  db: Database,
  sender: PushSender,
  nowMs: number,
): Promise<number> {
  const nowIso = new Date(nowMs).toISOString();
  const reviewsCap = categoryCap('reviews');
  const reviewsSinceIso = new Date(
    nowMs - (reviewsCap?.windowDays ?? C.notify.reviewsWindowDays) * MS_PER_DAY,
  ).toISOString();
  const growthSinceIso = new Date(
    nowMs - C.notify.stageUpLookbackMinutes * MS_PER_MINUTE,
  ).toISOString();

  const targets = await listPushTargets(db);
  let accepted = 0;
  for (let i = 0; i < targets.length; i += BATCH) {
    const batch = targets.slice(i, i + BATCH);
    const ids = batch.map((t) => t.userId);
    const [prefs, reviews, reviewsRecent, growth] = await Promise.all([
      listPushPrefs(db, ids),
      listReviewSummaries(db, ids, nowIso),
      countRecentPushes(db, ids, 'reviews', reviewsSinceIso),
      listTreeGrowth(db, ids, growthSinceIso),
    ]);
    const growthOf = new Map<string, TreeGrowthRow[]>();
    for (const g of growth) growthOf.set(g.userId, [...(growthOf.get(g.userId) ?? []), g]);

    for (const t of batch) {
      try {
        accepted += await dispatchLearner(db, sender, nowMs, t, {
          prefs: prefs.get(t.userId) ?? new Map(),
          review: reviews.get(t.userId) ?? { due: 0, lastReviewAt: null },
          reviewsRecent: reviewsRecent.get(t.userId) ?? 0,
          growth: growthOf.get(t.userId) ?? [],
        });
      } catch (err: unknown) {
        // One learner's failure must not starve everyone after them. No token is in
        // scope of this message.
        logger.error({ userId: t.userId, err }, 'push dispatch failed for a learner');
      }
    }
  }
  return accepted;
}

async function dispatchLearner(
  db: Database,
  sender: PushSender,
  nowMs: number,
  t: PushTarget,
  s: {
    readonly prefs: ReadonlyMap<string, boolean>;
    readonly review: ReviewSummary;
    readonly reviewsRecent: number;
    readonly growth: readonly TreeGrowthRow[];
  },
): Promise<number> {
  const tz = t.tzOffsetMinutes ?? C.notify.fallbackTzOffsetMinutes;
  const prefs = pushPrefsWithDefaults(s.prefs);
  const reminderMinute =
    t.reminderTime === null
      ? null
      : Number(t.reminderTime.slice(0, 2)) * 60 + Number(t.reminderTime.slice(3, 5));
  const candidates: PushCandidate[] = [
    ...slotCandidates({
      userId: t.userId,
      nowMs,
      tzOffsetMinutes: tz,
      reminderMinute,
      lastActiveDate: t.lastActiveDate,
      streakLength: t.streakLength,
      dueCount: s.review.due,
      lastReviewAtMs: s.review.lastReviewAt === null ? null : Date.parse(s.review.lastReviewAt),
      prefs,
      reviewsRecent: s.reviewsRecent,
    }),
    ...stageUpCandidates(
      s.growth.flatMap((g) =>
        isSpecies(g.species)
          ? [{ treeId: g.treeId, species: g.species, gp: g.gp, gpInWindow: g.gpInWindow }]
          : [],
      ),
    ),
  ];
  if (candidates.length === 0) return 0;

  const nowIso = new Date(nowMs).toISOString();
  const minute = minuteOfDay(nowMs, tz);
  const dayStartIso = new Date(startOfLocalDayUtc(localDate(nowMs, tz), tz)).toISOString();
  const locale = pushLocale(t.uiLocale);
  const banglaNumerals = t.numerals === 'bengali';

  let accepted = 0;
  for (const c of candidates) {
    const cap = categoryCap(c.category);
    const result = await recordPush(
      db,
      {
        userId: t.userId,
        category: c.category,
        templateKey: c.template,
        variant: c.variant === null ? null : String(c.variant),
        dedupeKey: c.dedupeKey,
        payload: { url: c.link, values: c.values, locale },
        nowIso,
        dayStartIso,
        categorySinceIso:
          cap === null ? null : new Date(nowMs - cap.windowDays * MS_PER_DAY).toISOString(),
      },
      (counts) =>
        gatePush({
          category: c.category,
          enabled: prefs[c.category],
          minute,
          quietHours: t.quietHours,
          ...counts,
        }),
    );
    if (result.kind === 'duplicate' || !result.decision.send) continue;

    const { title, body } = renderPush(c, locale, banglaNumerals);
    const data: PushData = { url: c.link, analyticsId: result.id, templateKey: c.template };
    const tickets = await sender.send(t.devices.map((d) => ({ to: d.token, title, body, data })));

    const dead: string[] = [];
    const receipts: string[] = [];
    const failures: string[] = [];
    tickets.forEach((ticket, i) => {
      if (ticket.kind === 'ok') receipts.push(ticket.id);
      else if (ticket.kind === 'dead_token') {
        const device = t.devices[i];
        if (device !== undefined) dead.push(device.deviceId);
        failures.push('DeviceNotRegistered');
      } else failures.push(ticket.kind === 'rejected' ? ticket.code : 'unavailable');
    });
    await invalidatePushTokens(db, dead);
    const sent = receipts.length > 0;
    await finishPush(db, {
      id: result.id,
      createdAt: result.createdAt,
      status: sent ? 'sent' : 'failed',
      // Expo receipt ids, for a later receipt check; else why it failed. Never a token.
      providerRef: sent ? receipts.join(',') : [...new Set(failures)].join(','),
      sentAt: sent ? nowIso : null,
    });
    if (sent) accepted += 1;
  }
  return accepted;
}
