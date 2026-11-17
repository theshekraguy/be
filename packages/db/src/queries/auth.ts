/**
 * Identity and session queries — ring 3 (CLAUDE.md §3.3).
 *
 * `05 §7`, narrowed by `20 §3.1` to Google Sign-In and email/password. Nothing here
 * decides anything: hashing, token minting and the reuse policy live in the API's
 * auth service. These functions load and persist, and keep the multi-row writes —
 * a new account, a refresh-token rotation, a logout-everywhere — atomic.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import {
  authIdentities,
  devices,
  refreshTokens,
  userProfiles,
  userSettings,
  users,
} from '../schema/identity.js';
import { examAttempts, exams } from '../schema/assessment.js';

export type UserStatus = 'active' | 'suspended' | 'deleted';
export type IdentityProvider = 'email' | 'google';

/** What authentication needs about a user — and nothing a learner would see. */
export interface AuthUserRow {
  readonly id: string;
  readonly passwordHash: string | null;
  readonly status: UserStatus;
  readonly tokenVersion: number;
  readonly createdAt: string;
}

const authUserColumns = {
  id: users.id,
  passwordHash: users.passwordHash,
  status: users.status,
  tokenVersion: users.tokenVersion,
  createdAt: users.createdAt,
};

export async function findUserByEmail(db: Database, email: string): Promise<AuthUserRow | null> {
  // `users.email` is citext, so the comparison is case-insensitive in the column type
  // itself rather than in a `lower()` that one query would eventually forget.
  const rows = await db.select(authUserColumns).from(users).where(eq(users.email, email)).limit(1);
  return rows[0] ?? null;
}

export async function findUserById(db: Database, id: string): Promise<AuthUserRow | null> {
  const rows = await db.select(authUserColumns).from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function findUserByIdentity(
  db: Database,
  provider: IdentityProvider,
  providerUid: string,
): Promise<AuthUserRow | null> {
  const rows = await db
    .select(authUserColumns)
    .from(authIdentities)
    .innerJoin(users, eq(users.id, authIdentities.userId))
    .where(and(eq(authIdentities.provider, provider), eq(authIdentities.providerUid, providerUid)))
    .limit(1);
  return rows[0] ?? null;
}

export interface NewAccount {
  readonly email: string;
  /** Argon2id. Null for a Google-only account. */
  readonly passwordHash: string | null;
  readonly emailVerifiedAt: string | null;
  readonly displayName: string;
  readonly uiLocale: string;
  readonly identity: { readonly provider: IdentityProvider; readonly providerUid: string };
}

/** Why an account could not be created. Not an exception: both are expected races. */
export type CreateAccountResult =
  | { readonly kind: 'created'; readonly userId: string }
  | { readonly kind: 'email_taken' }
  | { readonly kind: 'identity_taken' };

class Rollback extends Error {
  constructor(readonly result: CreateAccountResult) {
    super(result.kind);
  }
}

/**
 * Creates the user, their profile, their settings and their first identity — in one
 * transaction, so a half-made account (a `users` row with no profile) cannot exist.
 *
 * `ON CONFLICT DO NOTHING` + `RETURNING` rather than catching `23505`: two sign-ups
 * racing on one email is ordinary, and the loser should learn which constraint it
 * hit without the transaction being aborted underneath it.
 */
export async function createAccount(db: Database, a: NewAccount): Promise<CreateAccountResult> {
  try {
    return await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(users)
        .values({
          email: a.email,
          passwordHash: a.passwordHash,
          emailVerifiedAt: a.emailVerifiedAt,
          uiLocale: a.uiLocale,
        })
        .onConflictDoNothing()
        .returning({ id: users.id });
      const userId = inserted[0]?.id;
      if (userId === undefined) throw new Rollback({ kind: 'email_taken' });

      const identity = await tx
        .insert(authIdentities)
        .values({ userId, provider: a.identity.provider, providerUid: a.identity.providerUid })
        .onConflictDoNothing()
        .returning({ id: authIdentities.id });
      if (identity[0] === undefined) throw new Rollback({ kind: 'identity_taken' });

      await tx.insert(userProfiles).values({ userId, displayName: a.displayName });
      await tx.insert(userSettings).values({ userId });
      return { kind: 'created', userId } as const;
    });
  } catch (err: unknown) {
    if (err instanceof Rollback) return err.result;
    throw err;
  }
}

/**
 * Records the device a session was issued to.
 *
 * `install_id` is client-generated and stable across logouts (`06 §2`), so a phone
 * that signs out of one account and into another moves to the new owner rather than
 * becoming a second row.
 *
 * `platform` is `'android'` because v0.1 ships on Android only (`20 §1`) and the
 * auth DTOs do not carry a platform. TODO(spec) `05 §16` AQ12: add it to the request contract
 * before an iOS or web client exists.
 */
export async function upsertDevice(
  db: Database,
  d: { readonly installId: string; readonly userId: string; readonly seenAt: string },
): Promise<string> {
  const rows = await db
    .insert(devices)
    .values({ installId: d.installId, userId: d.userId, platform: 'android', lastSeenAt: d.seenAt })
    .onConflictDoUpdate({
      target: devices.installId,
      set: { userId: d.userId, lastSeenAt: d.seenAt },
    })
    .returning({ id: devices.id });
  const id = rows[0]?.id;
  if (id === undefined) throw new Error('devices upsert returned no row');
  return id;
}

export interface NewRefreshToken {
  readonly userId: string;
  readonly familyId: string;
  /** SHA-256 of the opaque token. The token itself is never stored (`05 §7.2`). */
  readonly tokenHash: Uint8Array;
  readonly deviceId: string;
  readonly issuedAt: string;
  readonly expiresAt: string;
}

export async function insertRefreshToken(db: Database, t: NewRefreshToken): Promise<void> {
  await db.insert(refreshTokens).values(t);
}

export interface RefreshTokenRow {
  readonly id: string;
  readonly userId: string;
  readonly familyId: string;
  readonly deviceId: string | null;
  readonly deviceInstallId: string | null;
  readonly expiresAt: string;
  readonly rotatedAt: string | null;
  readonly revokedAt: string | null;
}

export async function findRefreshToken(
  db: Database,
  tokenHash: Uint8Array,
): Promise<RefreshTokenRow | null> {
  const rows = await db
    .select({
      id: refreshTokens.id,
      userId: refreshTokens.userId,
      familyId: refreshTokens.familyId,
      deviceId: refreshTokens.deviceId,
      deviceInstallId: devices.installId,
      expiresAt: refreshTokens.expiresAt,
      rotatedAt: refreshTokens.rotatedAt,
      revokedAt: refreshTokens.revokedAt,
    })
    .from(refreshTokens)
    .leftJoin(devices, eq(devices.id, refreshTokens.deviceId))
    .where(eq(refreshTokens.tokenHash, tokenHash))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Rotates a refresh token: marks the old one used and issues its successor, atomically.
 *
 * The `WHERE rotated_at IS NULL AND revoked_at IS NULL` guard is the reuse detector's
 * other half. Two requests presenting the same token concurrently both pass the
 * service's read; only one wins this UPDATE. The loser gets `false` and is treated
 * as a reuse, exactly as a replay would be — which is the safe reading, since a
 * legitimate client never sends one token twice.
 */
export async function rotateRefreshToken(
  db: Database,
  oldId: string,
  next: NewRefreshToken,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const claimed = await tx
      .update(refreshTokens)
      .set({ rotatedAt: next.issuedAt })
      .where(
        and(
          eq(refreshTokens.id, oldId),
          isNull(refreshTokens.rotatedAt),
          isNull(refreshTokens.revokedAt),
        ),
      )
      .returning({ id: refreshTokens.id });
    if (claimed[0] === undefined) return false;
    await tx.insert(refreshTokens).values(next);
    return true;
  });
}

/** `05 §7.2`: reuse of a rotated token revokes the whole family. */
export async function revokeRefreshFamily(
  db: Database,
  familyId: string,
  reason: string,
  at: string,
): Promise<void> {
  await db
    .update(refreshTokens)
    .set({ revokedAt: at, revokeReason: reason })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
}

/**
 * Logout-everywhere: revokes every live refresh token AND bumps `token_version`, so
 * access tokens already in the wild stop working on their next request rather than
 * living out their fifteen minutes (`05 §7.2`).
 */
export async function revokeAllSessions(
  db: Database,
  userId: string,
  reason: string,
  at: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(refreshTokens)
      .set({ revokedAt: at, revokeReason: reason })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
    await tx
      .update(users)
      .set({ tokenVersion: sql`${users.tokenVersion} + 1`, updatedAt: at })
      .where(eq(users.id, userId));
  });
}

/** The learner as the client sees them after signing in — `SessionUser` in schemas. */
export interface SessionUserRow {
  readonly id: string;
  readonly email: string | null;
  readonly displayName: string;
  readonly uiLocale: string;
  readonly isMinor: boolean;
  readonly band: 'beginner' | 'medium' | 'advanced';
  readonly learningGoal: string | null;
  readonly placementComplete: boolean;
  readonly createdAt: string;
}

export async function findSessionUser(
  db: Database,
  userId: string,
): Promise<SessionUserRow | null> {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: userProfiles.displayName,
      uiLocale: users.uiLocale,
      isMinor: users.isMinor,
      band: userProfiles.band,
      learningGoal: userProfiles.learningGoal,
      // A placement counts once it has been scored. `in_progress` and `submitted`
      // are not complete: an abandoned placement must be resumable (`03 ON-4`).
      placementComplete: sql<boolean>`exists (
        select 1 from ${examAttempts}
        join ${exams} on ${exams.id} = ${examAttempts.examId}
        where ${examAttempts.userId} = ${users.id}
          and ${exams.kind} = 'placement'
          and ${examAttempts.scoredAt} is not null
      )`,
      createdAt: users.createdAt,
    })
    .from(users)
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  return rows[0] ?? null;
}
