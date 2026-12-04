/**
 * Push-notification fixtures for the dispatcher and endpoint tests (T-055a): a learner
 * with a token-holding device, a pre-existing send, a tree that just grew, and read-backs
 * of `notification_sends` and `devices`. Test fixtures only — never called by the API.
 */
import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { quietHoursToRange, type StoredQuietHours } from '../queries/notify.js';
import { gpEvents, streaks, trees } from '../schema/gamification.js';
import { devices, userSettings, users } from '../schema/identity.js';
import { notificationPreferences } from '../schema/ops.js';
import { notificationSends } from '../schema/partitioned.js';

export interface PushLearnerSeed {
  readonly tzOffsetMinutes?: number;
  readonly lastActiveDate?: string;
  readonly streak?: number;
  readonly uiLocale?: string;
  readonly numerals?: 'latin' | 'bengali';
  /** `HH:MM`. */
  readonly reminderTime?: string;
  readonly quietHours?: StoredQuietHours;
  readonly prefs?: Readonly<Record<string, boolean>>;
  /** An anonymised tombstone (`0011`) that still has a device row. */
  readonly deleted?: boolean;
  /** The device's `last_seen_at`. */
  readonly seenAt?: string;
}

export interface SeededPushLearner {
  readonly id: string;
  readonly token: string;
  readonly deviceId: string;
}

export async function seedPushLearner(
  db: Database,
  o: PushLearnerSeed = {},
): Promise<SeededPushLearner> {
  const id = randomUUID();
  await db.insert(users).values({
    id,
    username: `push-${id.slice(0, 8)}`,
    email: o.deleted === true ? null : `push-${id}@boro-eilish.test`,
    status: o.deleted === true ? 'deleted' : 'active',
    deletedAt: o.deleted === true ? (o.seenAt ?? '2026-12-01T00:00:00Z') : null,
    uiLocale: o.uiLocale ?? 'bn-BD',
  });
  await db.insert(userSettings).values({
    userId: id,
    numerals: o.numerals ?? 'latin',
    reminderTime: o.reminderTime ?? null,
    quietHours: o.quietHours === undefined ? null : quietHoursToRange(o.quietHours),
  });
  for (const [category, push] of Object.entries(o.prefs ?? {})) {
    await db.insert(notificationPreferences).values({ userId: id, category, push });
  }
  await db.insert(streaks).values({
    userId: id,
    currentLength: o.streak ?? 5,
    longestLength: o.streak ?? 5,
    lastActiveDate: o.lastActiveDate ?? null,
  });
  const { token, deviceId } = await seedPushDevice(db, id, {
    tzOffsetMinutes: o.tzOffsetMinutes ?? 360,
    ...(o.seenAt !== undefined ? { seenAt: o.seenAt } : {}),
  });
  return { id, token, deviceId };
}

/** Another device for a learner, holding a fresh token. */
export async function seedPushDevice(
  db: Database,
  userId: string,
  o: { readonly tzOffsetMinutes: number; readonly seenAt?: string },
): Promise<{ token: string; deviceId: string }> {
  const token = `ExponentPushToken[${randomUUID()}]`;
  const [row] = await db
    .insert(devices)
    .values({
      userId,
      installId: randomUUID(),
      platform: 'android',
      pushToken: token,
      tzOffsetMinutes: o.tzOffsetMinutes,
      lastSeenAt: o.seenAt ?? null,
    })
    .returning({ id: devices.id });
  if (row === undefined) throw new Error('devices insert returned no row');
  return { token, deviceId: row.id };
}

/** A send already on record — for the cap. */
export async function seedPushSend(
  db: Database,
  s: {
    readonly userId: string;
    readonly category: string;
    readonly templateKey: string;
    readonly dedupeKey: string;
    readonly status: 'sent' | 'failed' | 'suppressed';
    readonly createdAt: string;
  },
): Promise<void> {
  await db.insert(notificationSends).values({ ...s, channel: 'push' });
}

/** A tree at `gp` that received `amount` GP at `createdAt` (a `gp_events` row). */
export async function seedTreeGrowth(
  db: Database,
  g: {
    readonly userId: string;
    readonly species: 'hijol' | 'koroch' | 'sundari' | 'bot';
    readonly gp: number;
    readonly stage: number;
    readonly amount: number;
    readonly localDate: string;
    readonly createdAt: string;
  },
): Promise<string> {
  const [tree] = await db
    .insert(trees)
    .values({ userId: g.userId, species: g.species, ordinal: 1, gp: g.gp, stage: g.stage })
    .returning({ id: trees.id });
  if (tree === undefined) throw new Error('trees insert returned no row');
  await db.insert(gpEvents).values({
    userId: g.userId,
    treeId: tree.id,
    amount: g.amount,
    source: 'lesson',
    localDate: g.localDate,
    createdAt: g.createdAt,
  });
  return tree.id;
}

export interface InspectedPushSend {
  readonly id: string;
  readonly category: string;
  readonly templateKey: string;
  readonly dedupeKey: string | null;
  readonly status: string;
  readonly suppressReason: string | null;
  readonly providerRef: string | null;
}

/** Every send for a learner, oldest first. */
export async function inspectPushSends(db: Database, userId: string): Promise<InspectedPushSend[]> {
  return db
    .select({
      id: notificationSends.id,
      category: notificationSends.category,
      templateKey: notificationSends.templateKey,
      dedupeKey: notificationSends.dedupeKey,
      status: notificationSends.status,
      suppressReason: notificationSends.suppressReason,
      providerRef: notificationSends.providerRef,
    })
    .from(notificationSends)
    .where(eq(notificationSends.userId, userId))
    .orderBy(asc(notificationSends.createdAt), asc(notificationSends.id));
}

/** A device's push columns. */
export async function inspectDevicePush(
  db: Database,
  deviceId: string,
): Promise<{
  token: string | null;
  valid: boolean;
  tzOffsetMinutes: number | null;
  timezone: string | null;
} | null> {
  const [row] = await db
    .select({
      token: devices.pushToken,
      valid: devices.pushTokenValid,
      tzOffsetMinutes: devices.tzOffsetMinutes,
      timezone: devices.timezone,
    })
    .from(devices)
    .where(eq(devices.id, deviceId));
  return row ?? null;
}

/** The device rows of a learner, newest first — the endpoint tests find theirs here. */
export async function listLearnerDevices(db: Database, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: devices.id })
    .from(devices)
    .where(eq(devices.userId, userId))
    .orderBy(asc(devices.createdAt));
  return rows.map((r) => r.id);
}
