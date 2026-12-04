/**
 * Push notifications — ring 3. T-055a, `05 §12`, `06 §2` `devices`, `06 §12`, `24 §5` P117–P119.
 *
 * Nothing here decides whether a push may go out: the engine does (`gatePush`), from the
 * counts this file reads under the learner's notification lock. This file owns the
 * lock, the dedupe check, the `notification_sends` row and the device tokens.
 *
 * Tokens are written and read, never logged.
 */
import { and, eq, gte, inArray, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { PARTITIONED_TABLES, partitionName, plannedMonths } from '../partitions.js';
import { notificationPreferences } from '../schema/ops.js';
import { notificationSends } from '../schema/partitioned.js';
import { devices, refreshTokens, userSettings, users } from '../schema/identity.js';
import { srsCards } from '../schema/learning.js';
import { gpEvents, streaks, trees } from '../schema/gamification.js';
import type { Tx } from './completion.js';

// ── devices ────────────────────────────────────────────────────────────────────

/** The device this session (refresh-token family = the access token's `sid`) signed in on. */
export async function findSessionDevice(
  db: Database,
  userId: string,
  familyId: string,
): Promise<string | null> {
  const rows = await db
    .select({ deviceId: refreshTokens.deviceId })
    .from(refreshTokens)
    .where(
      and(
        eq(refreshTokens.familyId, familyId),
        eq(refreshTokens.userId, userId),
        isNotNull(refreshTokens.deviceId),
      ),
    )
    .limit(1);
  return rows[0]?.deviceId ?? null;
}

/**
 * Stores a device's push token and current offset, and takes the same token off any
 * other device row: one phone, one owner, so a phone handed to a new account never
 * receives the old account's pushes. Re-registering a token that was pruned revives it.
 */
export async function setDevicePushToken(
  db: Database,
  d: {
    readonly deviceId: string;
    readonly token: string;
    readonly tzOffsetMinutes: number;
    readonly timezone: string | null;
    readonly seenAt: string;
  },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(devices)
      .set({ pushToken: null })
      .where(and(eq(devices.pushToken, d.token), ne(devices.id, d.deviceId)));
    await tx
      .update(devices)
      .set({
        pushToken: d.token,
        pushTokenValid: true,
        tzOffsetMinutes: d.tzOffsetMinutes,
        ...(d.timezone !== null ? { timezone: d.timezone } : {}),
        lastSeenAt: d.seenAt,
      })
      .where(eq(devices.id, d.deviceId));
  });
}

export async function clearDevicePushToken(db: Database, deviceId: string): Promise<void> {
  await db.update(devices).set({ pushToken: null }).where(eq(devices.id, deviceId));
}

/** `05 §13` dead-token pruning: Expo said `DeviceNotRegistered`. Kept, marked invalid. */
export async function invalidatePushTokens(
  db: Database,
  deviceIds: readonly string[],
): Promise<void> {
  if (deviceIds.length === 0) return;
  await db
    .update(devices)
    .set({ pushTokenValid: false })
    .where(inArray(devices.id, [...deviceIds]));
}

// ── preferences ──────────────────────────────────────────────────────────────

/** Whole local hours `[startHour, endHour)`; `startHour > endHour` wraps midnight. */
export interface StoredQuietHours {
  readonly startHour: number;
  readonly endHour: number;
}

/**
 * `user_settings.quiet_hours` is an `int4range`, and `06`'s own example `[23,7)` cannot
 * be stored — a range's lower bound may not exceed its upper (DBQ15). A wrapping window
 * is therefore stored with its end pushed past midnight: 23:00–07:00 is `[23,31)`.
 * Every bound stays in `0..47` and the end is always after the start (P119).
 */
export function quietHoursToRange(q: StoredQuietHours): string {
  const end = q.endHour > q.startHour ? q.endHour : q.endHour + 24;
  return `[${q.startHour},${end})`;
}

/** The inverse of `quietHoursToRange`. Empty or unreadable is "none". */
export function quietHoursFromRange(range: string | null): StoredQuietHours | null {
  if (range === null) return null;
  const m = /^\[(\d+),(\d+)\)$/.exec(range.trim());
  if (m === null) return null;
  const lo = Number(m[1]);
  const hi = Number(m[2]);
  if (!(hi > lo) || lo > 23 || hi - lo >= 24) return null;
  return { startHour: lo, endHour: hi % 24 };
}

export interface NotificationSettingsRow {
  /** Stored push toggles by category; a category without a row takes the engine default. */
  readonly prefs: ReadonlyMap<string, boolean>;
  readonly quietHours: StoredQuietHours | null;
  /** `HH:MM`, or null for "smart". */
  readonly reminderTime: string | null;
}

/** Null when the learner has no settings row (every account is created with one). */
export async function getNotificationSettings(
  db: Database,
  userId: string,
): Promise<NotificationSettingsRow | null> {
  const [settings, prefs] = await Promise.all([
    db
      .select({ quietHours: userSettings.quietHours, reminderTime: userSettings.reminderTime })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1),
    db
      .select({ category: notificationPreferences.category, push: notificationPreferences.push })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId)),
  ]);
  const s = settings[0];
  if (s === undefined) return null;
  return {
    prefs: new Map(prefs.map((p) => [p.category, p.push])),
    quietHours: quietHoursFromRange(s.quietHours),
    reminderTime: s.reminderTime === null ? null : s.reminderTime.slice(0, 5),
  };
}

export interface NotificationSettingsPatch {
  readonly prefs?: Readonly<Record<string, boolean>>;
  /** Null clears. */
  readonly quietHours?: StoredQuietHours | null;
  /** `HH:MM`; null clears. */
  readonly reminderTime?: string | null;
}

/** A partial update in one transaction. Nothing is awarded, so a replay writes the same. */
export async function updateNotificationSettings(
  db: Database,
  userId: string,
  patch: NotificationSettingsPatch,
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const [category, push] of Object.entries(patch.prefs ?? {})) {
      await tx
        .insert(notificationPreferences)
        .values({ userId, category, push })
        .onConflictDoUpdate({
          target: [notificationPreferences.userId, notificationPreferences.category],
          set: { push },
        });
    }
    const set: { quietHours?: string | null; reminderTime?: string | null } = {};
    if (patch.quietHours !== undefined) {
      set.quietHours = patch.quietHours === null ? null : quietHoursToRange(patch.quietHours);
    }
    if (patch.reminderTime !== undefined) set.reminderTime = patch.reminderTime;
    if (Object.keys(set).length > 0) {
      await tx
        .update(userSettings)
        .set({ ...set, updatedAt: sql`now()` })
        .where(eq(userSettings.userId, userId));
    }
  });
}

// ── the dispatcher's reads ────────────────────────────────────────────────────

export interface PushDevice {
  readonly deviceId: string;
  readonly token: string;
}

/** A learner with at least one valid push token, and what the slot rules need. */
export interface PushTarget {
  readonly userId: string;
  readonly uiLocale: string;
  readonly numerals: string;
  readonly reminderTime: string | null;
  readonly quietHours: StoredQuietHours | null;
  /** The offset of their most recently seen device with a token; null if none recorded. */
  readonly tzOffsetMinutes: number | null;
  readonly lastActiveDate: string | null;
  readonly streakLength: number;
  readonly devices: readonly PushDevice[];
}

/**
 * Every learner who can receive a push. Uses `devices_push_idx`. A deleted
 * (`status <> 'active'`) account is never a target.
 */
export async function listPushTargets(db: Database): Promise<PushTarget[]> {
  const rows = await db
    .select({
      userId: users.id,
      uiLocale: users.uiLocale,
      numerals: userSettings.numerals,
      reminderTime: userSettings.reminderTime,
      quietHours: userSettings.quietHours,
      lastActiveDate: streaks.lastActiveDate,
      streakLength: sql<number>`coalesce(${streaks.currentLength}, 0)::int`,
      deviceId: devices.id,
      token: devices.pushToken,
      tzOffsetMinutes: devices.tzOffsetMinutes,
      lastSeenAt: devices.lastSeenAt,
    })
    .from(devices)
    .innerJoin(users, eq(users.id, devices.userId))
    .innerJoin(userSettings, eq(userSettings.userId, users.id))
    .leftJoin(streaks, eq(streaks.userId, users.id))
    .where(
      and(
        isNotNull(devices.pushToken),
        eq(devices.pushTokenValid, true),
        eq(users.status, 'active'),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(users.id, sql`${devices.lastSeenAt} DESC NULLS LAST`);

  const out = new Map<string, PushTarget & { devices: PushDevice[] }>();
  for (const r of rows) {
    if (r.token === null) continue;
    const seen = out.get(r.userId);
    if (seen !== undefined) {
      seen.devices.push({ deviceId: r.deviceId, token: r.token });
      continue;
    }
    out.set(r.userId, {
      userId: r.userId,
      uiLocale: r.uiLocale,
      numerals: r.numerals,
      reminderTime: r.reminderTime === null ? null : r.reminderTime.slice(0, 5),
      quietHours: quietHoursFromRange(r.quietHours),
      tzOffsetMinutes: r.tzOffsetMinutes,
      lastActiveDate: r.lastActiveDate,
      streakLength: r.streakLength,
      devices: [{ deviceId: r.deviceId, token: r.token }],
    });
  }
  return [...out.values()];
}

/** Stored push toggles for these learners. */
export async function listPushPrefs(
  db: Database,
  userIds: readonly string[],
): Promise<Map<string, Map<string, boolean>>> {
  const out = new Map<string, Map<string, boolean>>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({
      userId: notificationPreferences.userId,
      category: notificationPreferences.category,
      push: notificationPreferences.push,
    })
    .from(notificationPreferences)
    .where(inArray(notificationPreferences.userId, [...userIds]));
  for (const r of rows) {
    const m = out.get(r.userId) ?? new Map<string, boolean>();
    m.set(r.category, r.push);
    out.set(r.userId, m);
  }
  return out;
}

export interface ReviewSummary {
  readonly due: number;
  readonly lastReviewAt: string | null;
}

/** Due cards (as `listDueCards` counts them) and the newest review, per learner. */
export async function listReviewSummaries(
  db: Database,
  userIds: readonly string[],
  nowIso: string,
): Promise<Map<string, ReviewSummary>> {
  const out = new Map<string, ReviewSummary>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({
      userId: srsCards.userId,
      due: sql<number>`(count(*) FILTER (WHERE ${srsCards.state} IN ('learning','review','relearning')
        AND ${srsCards.suspendedAt} IS NULL AND ${srsCards.dueAt} <= ${nowIso}))::int`,
      lastReviewAt: sql<string | null>`max(${srsCards.lastReviewAt})::text`,
    })
    .from(srsCards)
    .where(inArray(srsCards.userId, [...userIds]))
    .groupBy(srsCards.userId);
  for (const r of rows) {
    out.set(r.userId, { due: r.due, lastReviewAt: r.lastReviewAt });
  }
  return out;
}

export interface TreeGrowthRow {
  readonly userId: string;
  readonly treeId: string;
  readonly species: string;
  readonly gp: number;
  readonly gpInWindow: number;
}

/** Trees that received GP at or after `sinceIso`, with how much. `gp_events` is only read. */
export async function listTreeGrowth(
  db: Database,
  userIds: readonly string[],
  sinceIso: string,
): Promise<TreeGrowthRow[]> {
  if (userIds.length === 0) return [];
  return db
    .select({
      userId: trees.userId,
      treeId: trees.id,
      species: sql<string>`${trees.species}::text`,
      gp: trees.gp,
      gpInWindow: sql<number>`sum(${gpEvents.amount})::int`,
    })
    .from(gpEvents)
    .innerJoin(trees, eq(trees.id, gpEvents.treeId))
    .where(and(inArray(gpEvents.userId, [...userIds]), gte(gpEvents.createdAt, sinceIso)))
    .groupBy(trees.userId, trees.id, trees.species, trees.gp);
}

// ── recording a push ──────────────────────────────────────────────────────────

/** The statuses a push counts toward a cap with. `failed` and `suppressed` never reached anyone. */
const COUNTED = ['queued', 'sent', 'delivered', 'opened'] as const;

/**
 * Pushes of one category counted since `sinceIso`, per learner — the dispatcher asks
 * before choosing reviews due over the practice reminder (`03 NT-4` "max 2/week").
 * `recordPush` re-counts under the lock; this read only steers the choice.
 */
export async function countRecentPushes(
  db: Database,
  userIds: readonly string[],
  category: string,
  sinceIso: string,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({ userId: notificationSends.userId, n: sql<number>`count(*)::int` })
    .from(notificationSends)
    .where(
      and(
        inArray(notificationSends.userId, [...userIds]),
        eq(notificationSends.channel, 'push'),
        eq(notificationSends.category, category),
        inArray(notificationSends.status, [...COUNTED]),
        gte(notificationSends.createdAt, sinceIso),
      ),
    )
    .groupBy(notificationSends.userId);
  for (const r of rows) out.set(r.userId, r.n);
  return out;
}

export interface PushCounts {
  /** Non-transactional pushes since the start of the learner's local today. */
  readonly pushesToday: number;
  /** Pushes of this category since `categorySinceIso` (0 when not asked). */
  readonly categoryRecent: number;
}

export interface NewPush {
  readonly userId: string;
  readonly category: string;
  readonly templateKey: string;
  readonly variant: string | null;
  readonly dedupeKey: string;
  readonly payload: Readonly<Record<string, unknown>>;
  /** The decision instant — also the row's `created_at`, so "today" is the clock's today. */
  readonly nowIso: string;
  readonly dayStartIso: string;
  readonly categorySinceIso: string | null;
}

export type PushDecision =
  { readonly send: true } | { readonly send: false; readonly reason: string };

export type RecordPushResult =
  | { readonly kind: 'duplicate' }
  | {
      readonly kind: 'recorded';
      readonly id: string;
      readonly createdAt: string;
      readonly decision: PushDecision;
    };

async function lockNotify(tx: Tx, userId: string): Promise<void> {
  // A transaction-scoped advisory lock per learner, not the reward lock (`lockLearner`):
  // a push decision must not queue behind a lesson completion, only behind another
  // push decision for the same learner. Two dispatcher runs (a restart, a second
  // instance) therefore see each other's rows: the dedupe and the cap hold.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`notify:${userId}`}, 0))`);
}

/**
 * `05 §12` steps 1–4 for one push, atomically: lock the learner, skip a dedupe key
 * already recorded (writing nothing), count, let the caller's `decide` (the engine)
 * rule, and record the outcome — `queued` to send, or `suppressed` with its reason.
 * The vendor is called AFTER this commits, never inside the lock.
 */
export async function recordPush(
  db: Database,
  p: NewPush,
  decide: (counts: PushCounts) => PushDecision,
): Promise<RecordPushResult> {
  return db.transaction(async (tx) => {
    await lockNotify(tx, p.userId);
    const dup = await tx
      .select({ one: sql<number>`1` })
      .from(notificationSends)
      .where(
        and(eq(notificationSends.userId, p.userId), eq(notificationSends.dedupeKey, p.dedupeKey)),
      )
      .limit(1);
    if (dup.length > 0) return { kind: 'duplicate' } as const;

    const counted = and(
      eq(notificationSends.userId, p.userId),
      eq(notificationSends.channel, 'push'),
      inArray(notificationSends.status, [...COUNTED]),
      lte(notificationSends.createdAt, p.nowIso),
    );
    const [today] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(notificationSends)
      .where(
        and(
          counted,
          ne(notificationSends.category, 'billing'),
          gte(notificationSends.createdAt, p.dayStartIso),
        ),
      );
    let categoryRecent = 0;
    if (p.categorySinceIso !== null) {
      const [recent] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(notificationSends)
        .where(
          and(
            counted,
            eq(notificationSends.category, p.category),
            gte(notificationSends.createdAt, p.categorySinceIso),
          ),
        );
      categoryRecent = recent?.n ?? 0;
    }

    const decision = decide({ pushesToday: today?.n ?? 0, categoryRecent });
    const [row] = await tx
      .insert(notificationSends)
      .values({
        userId: p.userId,
        channel: 'push',
        category: p.category,
        templateKey: p.templateKey,
        variant: p.variant,
        dedupeKey: p.dedupeKey,
        payload: p.payload,
        status: decision.send ? 'queued' : 'suppressed',
        suppressReason: decision.send ? null : decision.reason,
        scheduledFor: p.nowIso,
        createdAt: p.nowIso,
      })
      .returning({ id: notificationSends.id, createdAt: notificationSends.createdAt });
    if (row === undefined) throw new Error('notification_sends insert returned no row');
    return { kind: 'recorded', id: row.id, createdAt: row.createdAt, decision } as const;
  });
}

/** The vendor's answer for a queued push: `sent` (Expo accepted it) or `failed`. */
export async function finishPush(
  db: Database,
  f: {
    readonly id: string;
    readonly createdAt: string;
    readonly status: 'sent' | 'failed';
    readonly providerRef: string | null;
    readonly sentAt: string | null;
  },
): Promise<void> {
  await db
    .update(notificationSends)
    .set({ status: f.status, providerRef: f.providerRef, sentAt: f.sentAt })
    .where(
      and(
        eq(notificationSends.id, f.id),
        eq(notificationSends.createdAt, f.createdAt),
        eq(notificationSends.status, 'queued'),
      ),
    );
}

// ── partitions ────────────────────────────────────────────────────────────────

/**
 * `06 §13` `partition-maintenance`, create half: this month and the next three for every
 * range-partitioned table. A partitioned table with no partition for today rejects every
 * insert, and the dispatcher writes `notification_sends` (P119). Idempotent. Dropping
 * expired partitions stays with `scripts/partitions.ts --prune`, run by hand: deleting
 * data is not something a cron should start doing unannounced.
 *
 * DDL cannot be parameterised, so the statement is built — from `PARTITIONED_TABLES`
 * constants and dates `plannedMonths` formats itself; no input reaches it.
 */
export async function ensureMonthlyPartitions(db: Database, now: Date): Promise<number> {
  let n = 0;
  for (const table of PARTITIONED_TABLES) {
    for (const month of plannedMonths(now)) {
      await db.execute(
        sql.raw(
          `CREATE TABLE IF NOT EXISTS ${partitionName(table, month)} PARTITION OF ${table} ` +
            `FOR VALUES FROM ('${month.from}') TO ('${month.to}')`,
        ),
      );
      n += 1;
    }
  }
  return n;
}
