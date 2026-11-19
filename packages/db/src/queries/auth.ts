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
export type IdentityProvider = 'email' | 'google' | 'guest';

/** What authentication needs about a user — and nothing a learner would see. */
export interface AuthUserRow {
  readonly id: string;
  readonly passwordHash: string | null;
  readonly status: UserStatus;
  readonly tokenVersion: number;
  /** A device-bound guest with no email yet (`03 ON-6`, DBQ6). */
  readonly isGuest: boolean;
  readonly createdAt: string;
}

const authUserColumns = {
  id: users.id,
  passwordHash: users.passwordHash,
  status: users.status,
  tokenVersion: users.tokenVersion,
  isGuest: users.isGuest,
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
  /** Null only for a guest — `users_guest_has_no_identity` enforces both directions. */
  readonly email: string | null;
  /** Argon2id. Null for a Google-only account. */
  readonly passwordHash: string | null;
  readonly emailVerifiedAt: string | null;
  readonly displayName: string;
  readonly uiLocale: string;
  readonly identity: { readonly provider: IdentityProvider; readonly providerUid: string };
  readonly isGuest?: boolean;
}

/** Why an account could not be created. Not an exception: both are expected races. */
export type CreateAccountResult =
  | { readonly kind: 'created'; readonly userId: string }
  | { readonly kind: 'email_taken' }
  | { readonly kind: 'identity_taken' };

/** Aborts a transaction with an expected outcome rather than an error. */
class Rollback<R extends { readonly kind: string }> extends Error {
  constructor(readonly result: R) {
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
          isGuest: a.isGuest ?? false,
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
    if (err instanceof Rollback) return err.result as CreateAccountResult;
    throw err;
  }
}

export interface GuestUpgrade {
  readonly guestUserId: string;
  readonly email: string;
  readonly passwordHash: string | null;
  readonly emailVerifiedAt: string | null;
  /** Replaces the guest's display name. Null keeps it. */
  readonly displayName: string | null;
  readonly at: string;
  readonly identity: {
    readonly provider: Exclude<IdentityProvider, 'guest'>;
    readonly providerUid: string;
  };
}

export type UpgradeGuestResult =
  | { readonly kind: 'upgraded' }
  /** The row is no longer a guest — upgraded already, by a retry or a racing request. */
  | { readonly kind: 'not_guest' }
  | { readonly kind: 'email_taken' }
  | { readonly kind: 'identity_taken' };

/**
 * Turns a guest into a full account IN PLACE (DBQ6, decided 2026-11-17): the same
 * `users.id` gains an email and a sign-in identity, and loses its `guest` identity.
 *
 * Nothing the guest earned moves, because nothing has to — every ledger row already
 * points at this id. That is what makes `03 ON-6`'s "without duplication" true by
 * construction, and why no append-only table is touched.
 *
 * The `guest` identity is deleted because the install id is the guest's only
 * credential, and it is not a secret worth an account: once the row has an email,
 * knowing the install id must no longer sign anyone into it.
 */
export async function upgradeGuest(db: Database, u: GuestUpgrade): Promise<UpgradeGuestResult> {
  try {
    return await db.transaction(async (tx) => {
      // `is_guest` is cleared in the same statement that sets the email:
      // `users_guest_has_no_identity` rejects any other order.
      const claimed = await tx
        .update(users)
        .set({
          email: u.email,
          passwordHash: u.passwordHash,
          emailVerifiedAt: u.emailVerifiedAt,
          isGuest: false,
          updatedAt: u.at,
        })
        .where(and(eq(users.id, u.guestUserId), eq(users.isGuest, true)))
        .returning({ id: users.id });
      if (claimed[0] === undefined) throw new Rollback({ kind: 'not_guest' });

      const identity = await tx
        .insert(authIdentities)
        .values({
          userId: u.guestUserId,
          provider: u.identity.provider,
          providerUid: u.identity.providerUid,
        })
        .onConflictDoNothing()
        .returning({ id: authIdentities.id });
      if (identity[0] === undefined) throw new Rollback({ kind: 'identity_taken' });

      await tx
        .delete(authIdentities)
        .where(and(eq(authIdentities.userId, u.guestUserId), eq(authIdentities.provider, 'guest')));
      if (u.displayName !== null) {
        await tx
          .update(userProfiles)
          .set({ displayName: u.displayName, updatedAt: u.at })
          .where(eq(userProfiles.userId, u.guestUserId));
      }
      return { kind: 'upgraded' } as const;
    });
  } catch (err: unknown) {
    if (err instanceof Rollback) return err.result as UpgradeGuestResult;
    // An UPDATE has no ON CONFLICT, so a taken email surfaces as a unique violation.
    if (isUniqueViolation(err, 'users_email_key')) return { kind: 'email_taken' };
    throw err;
  }
}

function isUniqueViolation(err: unknown, constraint: string): boolean {
  // drizzle wraps the driver error; the postgres.js error is on `cause`.
  for (
    let e: unknown = err;
    typeof e === 'object' && e !== null;
    e = (e as { cause?: unknown }).cause
  ) {
    const pg = e as { code?: unknown; constraint_name?: unknown };
    if (pg.code === '23505' && pg.constraint_name === constraint) return true;
  }
  return false;
}

/**
 * Records the device a session was issued to.
 *
 * `install_id` is client-generated and stable across logouts (`06 §2`), so a phone
 * that signs out of one account and into another moves to the new owner rather than
 * becoming a second row.
 *
 * `platform` comes from the request (`05 §16` AQ12), defaulting to `'android'` because
 * v0.1 ships on Android only (`20 §1`). A device that reinstalls on another platform
 * keeps its row and takes the new platform.
 */
export async function upsertDevice(
  db: Database,
  d: {
    readonly installId: string;
    readonly userId: string;
    readonly seenAt: string;
    readonly platform: 'android' | 'ios' | 'web';
  },
): Promise<string> {
  const rows = await db
    .insert(devices)
    .values({
      installId: d.installId,
      userId: d.userId,
      platform: d.platform,
      lastSeenAt: d.seenAt,
    })
    .onConflictDoUpdate({
      target: devices.installId,
      set: { userId: d.userId, lastSeenAt: d.seenAt, platform: d.platform },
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
  readonly isGuest: boolean;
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
      isGuest: users.isGuest,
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

/**
 * Records onboarding (`03 ON-2`, `ON-3`, AQ18): the learner's reason and daily XP target.
 * Overwrites both; nothing is awarded, so a repeat is harmless.
 */
export async function saveOnboarding(
  db: Database,
  userId: string,
  o: { readonly learningGoal: string; readonly dailyGoalXp: number },
): Promise<void> {
  await db
    .update(userProfiles)
    .set({ learningGoal: o.learningGoal, dailyGoalXp: o.dailyGoalXp })
    .where(eq(userProfiles.userId, userId));
}

/**
 * Links a provider identity to an existing account (`05 §16` AQ8). False when that
 * identity already belongs to someone — a race the caller resolves by looking it up.
 */
export async function linkIdentity(
  db: Database,
  userId: string,
  identity: { readonly provider: IdentityProvider; readonly providerUid: string },
): Promise<boolean> {
  const rows = await db
    .insert(authIdentities)
    .values({ userId, provider: identity.provider, providerUid: identity.providerUid })
    .onConflictDoNothing()
    .returning({ id: authIdentities.id });
  return rows.length > 0;
}

/**
 * Anonymises an account — `03 ON-10`, T-058, DBQ5 option (b).
 *
 * One transaction. The `users` row stays as a tombstone with every personal field
 * cleared (`0011` lets it have no email and no phone); the profile keeps only
 * non-personal learning state; identities, refresh tokens and devices are deleted;
 * `token_version` is bumped so every live access token stops working at once. Ledger
 * rows keep their `user_id` and are never touched (I4, `06 §0`).
 *
 * A table added later that holds personal data must be scrubbed here too — `06 §17`
 * DBQ5 keeps the list.
 */
export async function anonymiseUser(db: Database, userId: string, at: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(users)
      .set({
        username: null,
        phoneE164: null,
        phoneVerifiedAt: null,
        email: null,
        emailVerifiedAt: null,
        passwordHash: null,
        birthYear: null,
        lastActiveAt: null,
        status: 'deleted',
        deletedAt: at,
        tokenVersion: sql`${users.tokenVersion} + 1`,
        updatedAt: at,
      })
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .returning({ id: users.id });
    if (updated.length === 0) return false;

    await tx
      .update(userProfiles)
      .set({
        displayName: '',
        avatarConfig: {},
        avatarUrl: null,
        bio: null,
        learningGoal: null,
        profileVisibility: 'private',
        updatedAt: at,
      })
      .where(eq(userProfiles.userId, userId));
    await tx.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
    await tx.delete(authIdentities).where(eq(authIdentities.userId, userId));
    await tx.delete(devices).where(eq(devices.userId, userId));
    return true;
  });
}
