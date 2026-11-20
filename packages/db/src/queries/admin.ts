/**
 * Admin identity and the audit log — ring 3. `20 §5.3`, `06 §12` (`admin_roles`,
 * `audit_log`). An admin is a `users` row with at least one `admin_roles` row; the
 * session is separate from the learner JWT (AQ16).
 */
import { and, desc, eq, ilike, isNull, lt, or, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { adminRoles, auditLog } from '../schema/ops.js';
import { userProfiles, userSettings, users } from '../schema/identity.js';
import { exercises, lessons, units, words } from '../schema/curriculum.js';
import { publishLessonVersion } from './publish.js';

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

export interface AuditRow {
  readonly id: string;
  readonly createdAt: string;
  readonly actorId: string | null;
  readonly action: string;
  readonly entityType: string | null;
  readonly entityId: string | null;
  readonly before: unknown;
  readonly after: unknown;
  readonly ip: string | null;
}

/**
 * The audit log, newest first, keyset on `(created_at, id)` (AQ21). The actor and
 * entity filters ride `audit_actor_idx` / `audit_entity_idx` (`06 §16`).
 */
export async function pageAudit(
  db: Database,
  args: {
    readonly limit: number;
    readonly after: { readonly at: string; readonly id: string } | null;
    readonly actorId?: string | undefined;
    readonly action?: string | undefined;
    readonly entityType?: string | undefined;
    readonly entityId?: string | undefined;
  },
): Promise<AuditRow[]> {
  const filters = [
    args.actorId === undefined ? undefined : eq(auditLog.actorId, args.actorId),
    args.action === undefined ? undefined : eq(auditLog.action, args.action),
    args.entityType === undefined ? undefined : eq(auditLog.entityType, args.entityType),
    args.entityId === undefined ? undefined : eq(auditLog.entityId, args.entityId),
    args.after === null
      ? undefined
      : or(
          lt(auditLog.createdAt, args.after.at),
          and(eq(auditLog.createdAt, args.after.at), lt(auditLog.id, args.after.id)),
        ),
  ].filter((f) => f !== undefined);
  const rows = await db
    .select({
      id: auditLog.id,
      createdAt: auditLog.createdAt,
      actorId: auditLog.actorId,
      action: auditLog.action,
      entityType: auditLog.entityType,
      entityId: auditLog.entityId,
      before: auditLog.before,
      after: auditLog.after,
      ip: auditLog.ip,
    })
    .from(auditLog)
    .where(filters.length === 0 ? undefined : and(...filters))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(args.limit);
  return rows;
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

export type ContentKind = 'unit' | 'lesson' | 'word';
export type ContentStatusValue = 'draft' | 'in_review' | 'live' | 'archived';

export type SetStatusOutcome =
  | { readonly kind: 'not_found' }
  | { readonly kind: 'stale'; readonly current: ContentStatusValue }
  | {
      readonly kind: 'changed';
      readonly before: ContentStatusValue;
      readonly after: ContentStatusValue;
      /** Set when a LESSON went live: the version just published (AQ24). */
      readonly publishedVersion: number | null;
    };

/** The SRS-target columns for every exercise in a lesson (EXT-1 / DBQ11). Ring 3 only fetches. */
export interface LessonExerciseTargetRow {
  readonly id: string;
  readonly senseId: string | null;
  readonly skillId: string | null;
}

/**
 * Every exercise belonging to a lesson, with the ids `cardTargetOf` needs.
 * The publish gate in ring 2 decides; this query does not.
 */
export async function listLessonExerciseTargets(
  db: Database,
  lessonId: string,
): Promise<LessonExerciseTargetRow[]> {
  return db
    .select({
      id: exercises.id,
      senseId: exercises.senseId,
      skillId: exercises.skillId,
    })
    .from(exercises)
    .where(eq(exercises.lessonId, lessonId));
}

const STATUS_TABLES = { unit: units, lesson: lessons, word: words } as const;

/**
 * Moves one unit, lesson or word to a new status and writes its audit row, in one
 * transaction (AQ22). The row is locked first, so two editors racing on the same item
 * cannot both pass the `from` check. Whether the move is ALLOWED is the caller's
 * (the engine's `canTransition`); this only enforces "you saw the current status".
 */
export async function setContentStatus(
  db: Database,
  a: {
    readonly kind: ContentKind;
    readonly id: string;
    readonly from: ContentStatusValue;
    readonly to: ContentStatusValue;
    readonly actorId: string;
    readonly ip: string | null;
    readonly userAgent: string | null;
  },
): Promise<SetStatusOutcome> {
  const table = STATUS_TABLES[a.kind];
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ status: table.status })
      .from(table)
      .where(eq(table.id, a.id))
      .for('update');
    if (row === undefined) return { kind: 'not_found' };
    if (row.status !== a.from) return { kind: 'stale', current: row.status };
    await tx
      .update(table)
      .set({ status: a.to, updatedAt: sql`now()` })
      .where(eq(table.id, a.id));
    // A lesson going live is frozen as a new version in the same transaction (AQ24).
    const publishedVersion =
      a.kind === 'lesson' && a.to === 'live'
        ? await publishLessonVersion(tx, { lessonId: a.id, actorId: a.actorId })
        : null;
    // `audit_log` is append-only: one INSERT per mutation (CLAUDE.md §10).
    await tx.insert(auditLog).values({
      actorId: a.actorId,
      action: 'content.status',
      entityType: a.kind,
      entityId: a.id,
      before: { status: a.from },
      after: publishedVersion === null ? { status: a.to } : { status: a.to, publishedVersion },
      ip: a.ip,
      userAgent: a.userAgent,
    });
    return { kind: 'changed', before: a.from, after: a.to, publishedVersion };
  });
}

export interface ContentListRow {
  readonly id: string;
  readonly label: string;
  readonly status: ContentStatusValue;
  readonly updatedAt: string;
}

/**
 * Units, lessons or words for the content status screen (AQ23), most recently
 * changed first, keyset on `(updated_at, id)`. `q` is a case-insensitive prefix of the
 * label; the `%` and `_` in it are escaped so a search is never a wildcard.
 */
export async function listContent(
  db: Database,
  a: {
    readonly kind: ContentKind;
    readonly status?: ContentStatusValue | undefined;
    readonly q?: string | undefined;
    readonly limit: number;
    readonly after: { readonly at: string; readonly id: string } | null;
  },
): Promise<ContentListRow[]> {
  const table = STATUS_TABLES[a.kind];
  const label = a.kind === 'word' ? words.lemma : a.kind === 'lesson' ? lessons.slug : units.slug;
  const filters = [
    a.status === undefined ? undefined : eq(table.status, a.status),
    a.q === undefined ? undefined : ilike(label, `${escapeLike(a.q)}%`),
    a.after === null
      ? undefined
      : or(
          lt(table.updatedAt, a.after.at),
          and(eq(table.updatedAt, a.after.at), lt(table.id, a.after.id)),
        ),
  ].filter((f) => f !== undefined);
  return db
    .select({ id: table.id, label, status: table.status, updatedAt: table.updatedAt })
    .from(table)
    .where(filters.length === 0 ? undefined : and(...filters))
    .orderBy(desc(table.updatedAt), desc(table.id))
    .limit(a.limit);
}

/** A LIKE pattern that matches `s` literally: `\`, `%` and `_` are escaped. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
