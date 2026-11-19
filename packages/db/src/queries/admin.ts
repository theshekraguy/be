/**
 * Admin identity and the audit log — ring 3. `20 §5.3`, `06 §12` (`admin_roles`,
 * `audit_log`). An admin is a `users` row with at least one `admin_roles` row; the
 * session is separate from the learner JWT (AQ16).
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { adminRoles, auditLog } from '../schema/ops.js';
import { userProfiles, userSettings, users } from '../schema/identity.js';

export const ADMIN_ROLES = [
  'owner',
  'admin',
  'content_editor',
  'content_reviewer',
  'support',
  'analyst',
  'readonly',
] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export interface AdminRow {
  readonly userId: string;
  readonly passwordHash: string | null;
  readonly tokenVersion: number;
  readonly roles: AdminRole[];
}

async function rolesOf(db: Database, userId: string): Promise<AdminRole[]> {
  const rows = await db
    .select({ role: adminRoles.role })
    .from(adminRoles)
    .where(eq(adminRoles.userId, userId));
  return rows.map((r) => r.role as AdminRole);
}

/** A live (not deleted) account by email, with its admin roles — possibly none. */
export async function findAdminByEmail(db: Database, email: string): Promise<AdminRow | null> {
  const [u] = await db
    .select({ id: users.id, passwordHash: users.passwordHash, tokenVersion: users.tokenVersion })
    .from(users)
    .where(and(eq(users.email, email), isNull(users.deletedAt)))
    .limit(1);
  if (u === undefined) return null;
  return {
    userId: u.id,
    passwordHash: u.passwordHash,
    tokenVersion: u.tokenVersion,
    roles: await rolesOf(db, u.id),
  };
}

export async function findAdminById(db: Database, userId: string): Promise<AdminRow | null> {
  const [u] = await db
    .select({ id: users.id, passwordHash: users.passwordHash, tokenVersion: users.tokenVersion })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  if (u === undefined) return null;
  return {
    userId: u.id,
    passwordHash: u.passwordHash,
    tokenVersion: u.tokenVersion,
    roles: await rolesOf(db, u.id),
  };
}

/** Kills every outstanding session of this user — admin cookie and learner JWT alike. */
export async function bumpTokenVersion(db: Database, userId: string): Promise<void> {
  await db
    .update(users)
    .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
    .where(eq(users.id, userId));
}

export interface AuditEntry {
  readonly actorId: string | null;
  /** `domain.verb`, e.g. `admin.login`, `content.publish`. */
  readonly action: string;
  readonly entityType?: string | null;
  readonly entityId?: string | null;
  readonly before?: unknown;
  readonly after?: unknown;
  readonly ip?: string | null;
  readonly userAgent?: string | null;
}

/** `audit_log` is append-only (trigger, `0002`): INSERT, never UPDATE. */
export async function insertAudit(db: Database, e: AuditEntry): Promise<void> {
  await db.insert(auditLog).values({
    actorId: e.actorId,
    action: e.action,
    entityType: e.entityType ?? null,
    entityId: e.entityId ?? null,
    before: e.before ?? null,
    after: e.after ?? null,
    ip: e.ip ?? null,
    userAgent: e.userAgent ?? null,
  });
}

export async function listAudit(db: Database, actorId: string | null) {
  return db
    .select({ action: auditLog.action, actorId: auditLog.actorId, ip: auditLog.ip })
    .from(auditLog)
    .where(actorId === null ? isNull(auditLog.actorId) : eq(auditLog.actorId, actorId));
}

/**
 * `20 §5.3`'s "one seeded admin row": creates (or finds) the account for `email` with
 * this Argon2id hash and grants `role`. Idempotent — re-running it resets the password
 * and keeps one role row. Audited as `admin.seed`.
 */
export async function seedAdmin(
  db: Database,
  a: { readonly email: string; readonly passwordHash: string; readonly role: AdminRole },
): Promise<string> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, a.email), isNull(users.deletedAt)))
      .limit(1);
    let userId = existing?.id;
    if (userId === undefined) {
      const [created] = await tx
        .insert(users)
        .values({ email: a.email, passwordHash: a.passwordHash, uiLocale: 'en', isGuest: false })
        .returning({ id: users.id });
      userId = created?.id;
      if (userId === undefined) throw new Error('users insert returned no row');
      await tx.insert(userProfiles).values({ userId, displayName: 'Admin' });
      await tx.insert(userSettings).values({ userId });
    } else {
      await tx
        .update(users)
        .set({ passwordHash: a.passwordHash, tokenVersion: sql`${users.tokenVersion} + 1` })
        .where(eq(users.id, userId));
    }
    await tx.insert(adminRoles).values({ userId, role: a.role }).onConflictDoNothing();
    await insertAudit(tx as unknown as Database, {
      actorId: userId,
      action: 'admin.seed',
      entityType: 'user',
      entityId: userId,
      after: { role: a.role },
    });
    return userId;
  });
}
