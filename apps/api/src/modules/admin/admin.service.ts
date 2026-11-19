import type { Clock } from '@boro/learning-engine';
import {
  bumpTokenVersion,
  findAdminByEmail,
  findAdminById,
  insertAudit,
  type AdminRole,
  type Database,
} from '@boro/db';
import {
  NotFoundError,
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
