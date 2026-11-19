import { canTransition, type Clock } from '@boro/learning-engine';
import {
  bumpTokenVersion,
  findAdminByEmail,
  findAdminById,
  insertAudit,
  pageAudit,
  listContent as listContentRows,
  setContentStatus as setContentStatusRow,
  type AdminRole,
  type Database,
} from '@boro/db';
import {
  AdminContentListResponse,
  AuditListResponse,
  SetContentStatusResponse,
  Uuid,
  type AdminContentKind,
  type AdminContentListQuery,
  type AuditQuery,
  type SetContentStatusRequest,
} from '@boro/schemas';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  RateLimitedError,
  UnauthenticatedError,
} from '../../common/errors/app-error.js';
import { verifyPassword } from '../auth/password.js';
import { createLimiter, type Limiter } from '../auth/rate-limit.js';
import { signAdminSession, verifyAdminSession } from './admin-session.js';

export interface AuthenticatedAdmin {
  readonly userId: string;
  readonly roles: readonly AdminRole[];
}

export interface AdminConfig {
  /** Null turns the whole admin surface off: every admin route answers 404. */
  readonly sessionSecret: string | null;
  readonly sessionTtlSeconds: number;
}

/** Who is asking — recorded on every audit row (`20 §5.3`). */
export interface RequestMeta {
  readonly ip: string;
  readonly userAgent: string | null;
}

/**
 * `20 §5.3`: aggressive rate limiting on the admin login. Per IP across all emails, and
 * per account on failures — the account check runs BEFORE the password, so a locked
 * account is not a password oracle (the learner login's rule, `05 §7.3`).
 */
const LOGIN_PER_IP = { limit: 10, windowMs: 15 * 60_000 } as const;
const FAILURES_PER_ACCOUNT = { limit: 5, windowMs: 15 * 60_000 } as const;

/**
 * Admin authentication — ring 2. `20 §5.3`, AQ16. Not the learner JWT path: a
 * separate, httpOnly-cookie session for an account that holds an `admin_roles` row.
 */
export class AdminService {
  private readonly perIp: Limiter = createLimiter(LOGIN_PER_IP);
  private readonly failures: Limiter = createLimiter(FAILURES_PER_ACCOUNT);

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly config: AdminConfig,
  ) {}

  /** The admin surface is off: answer as if it did not exist. */
  private secret(): string {
    if (this.config.sessionSecret === null) throw new NotFoundError('NOT_FOUND');
    return this.config.sessionSecret;
  }

  /**
   * The audit log, newest first (AQ21, `20 §5.3` screen 5). Reading it is not itself
   * audited: it changes nothing, and auditing reads would bury the mutations.
   */
  /** Content for the status screen (AQ23): one kind, newest change first, keyset. */
  async listContent(q: AdminContentListQuery): Promise<AdminContentListResponse> {
    this.secret();
    const after = q.cursor === undefined ? null : decodeKeysetCursor(q.cursor);
    const rows = await listContentRows(this.db, {
      kind: q.kind,
      status: q.status,
      q: q.q,
      limit: q.limit + 1,
      after,
    });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return AdminContentListResponse.parse({
      data: page.map((r) => ({
        kind: q.kind,
        id: r.id,
        label: r.label,
        status: r.status,
        updatedAt: new Date(r.updatedAt).toISOString(),
      })),
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeKeysetCursor({ at: last.updatedAt, id: last.id })
          : null,
    });
  }

  /**
   * Moves a unit, lesson or word between statuses (AQ22, T-074). The engine decides
   * whether this admin may make this move (`canTransition` — I6: only a reviewer,
   * admin or owner makes content live); the database checks the status the admin saw
   * is still current, changes it and writes the audit row in one transaction.
   */
  async setContentStatus(
    admin: AuthenticatedAdmin,
    kind: AdminContentKind,
    id: string,
    req: SetContentStatusRequest,
    meta: RequestMeta,
  ): Promise<SetContentStatusResponse> {
    this.secret();
    const decision = canTransition(admin.roles, req.from, req.to);
    if (!decision.ok) {
      if (decision.reason === 'no_such_transition') {
        throw new ValidationError([{ path: 'to', code: 'no_such_transition' }]);
      }
      throw new ForbiddenError('FORBIDDEN');
    }
    const out = await setContentStatusRow(this.db, {
      kind,
      id,
      from: req.from,
      to: req.to,
      actorId: admin.userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    if (out.kind === 'not_found') throw new NotFoundError('NOT_FOUND', { meta: { kind, id } });
    if (out.kind === 'stale') {
      throw new ConflictError('CONFLICT', { meta: { kind, id, current: out.current } });
    }
    return SetContentStatusResponse.parse({
      kind,
      id,
      status: out.after,
      publishedVersion: out.publishedVersion,
    });
  }

  async audit(q: AuditQuery): Promise<AuditListResponse> {
    this.secret();
    const after = q.cursor === undefined ? null : decodeKeysetCursor(q.cursor);
    // One extra row says whether a next page exists, without a COUNT.
    const rows = await pageAudit(this.db, {
      limit: q.limit + 1,
      after,
      actorId: q.actorId,
      action: q.action,
      entityType: q.entityType,
      entityId: q.entityId,
    });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return AuditListResponse.parse({
      data: page.map((r) => ({
        id: r.id,
        at: new Date(r.createdAt).toISOString(),
        actorId: r.actorId,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        before: r.before,
        after: r.after,
        ip: r.ip,
      })),
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeKeysetCursor({ at: last.createdAt, id: last.id })
          : null,
    });
  }

  /** Returns the cookie value. Every outcome is audited; the email never is. */
  async login(email: string, password: string, meta: RequestMeta): Promise<string> {
    const secret = this.secret();
    const now = this.clock.now();
    const ip = this.perIp.hit(meta.ip, now);
    if (!ip.allowed) throw new RateLimitedError(ip.retryAfterSeconds);
    const locked = this.failures.blocked(email, now);
    if (locked.blocked) throw new RateLimitedError(locked.retryAfterSeconds);

    const admin = await findAdminByEmail(this.db, email);
    // Always verifies (a dummy hash when unknown) so timing reveals nothing (`05 §7.3`).
    const ok = await verifyPassword(admin?.passwordHash ?? null, password);
    if (admin === null || !ok || admin.roles.length === 0) {
      this.failures.hit(email, now);
      await insertAudit(this.db, {
        actorId: null,
        action: 'admin.login_failed',
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      // A learner account with the right password but no role gets the same answer.
      throw new UnauthenticatedError('CREDENTIALS_INVALID');
    }
    this.failures.reset(email);
    await insertAudit(this.db, {
      actorId: admin.userId,
      action: 'admin.login',
      entityType: 'user',
      entityId: admin.userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return signAdminSession(secret, {
      uid: admin.userId,
      tv: admin.tokenVersion,
      exp: now + this.config.sessionTtlSeconds * 1000,
    });
  }

  /** The admin behind a cookie, or a 401. Re-reads roles and token version every time. */
  async authenticate(cookie: string | null): Promise<AuthenticatedAdmin> {
    const secret = this.secret();
    if (cookie === null) throw new UnauthenticatedError('UNAUTHENTICATED');
    const claims = verifyAdminSession(secret, cookie, this.clock.now());
    if (claims === null) throw new UnauthenticatedError('UNAUTHENTICATED');
    const admin = await findAdminById(this.db, claims.uid);
    if (admin === null || admin.tokenVersion !== claims.tv || admin.roles.length === 0) {
      throw new UnauthenticatedError('UNAUTHENTICATED');
    }
    return { userId: admin.userId, roles: admin.roles };
  }

  /** Server-side logout: bumping the token version kills every cookie of this admin. */
  async logout(admin: AuthenticatedAdmin, meta: RequestMeta): Promise<void> {
    await bumpTokenVersion(this.db, admin.userId);
    await insertAudit(this.db, {
      actorId: admin.userId,
      action: 'admin.logout',
      entityType: 'user',
      entityId: admin.userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  get ttlSeconds(): number {
    return this.config.sessionTtlSeconds;
  }
}

function encodeKeysetCursor(c: { at: string; id: string }): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

/** An unreadable cursor is the caller's mistake: 422, never a 500. */
function decodeKeysetCursor(raw: string): { at: string; id: string } {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      at?: unknown;
      id?: unknown;
    };
    if (typeof c.at === 'string' && typeof c.id === 'string' && Uuid.safeParse(c.id).success) {
      return { at: c.at, id: c.id };
    }
  } catch {
    // fall through
  }
  throw new AppError('VALIDATION_FAILED', { detail: 'cursor is not a keyset cursor' });
}
