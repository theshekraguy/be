import {
  CONTENT_QUALITY,
  WORD_LIVE_GAP_CODES,
  canEditContent,
  canTransition,
  cardTargetOf,
  qualityFlags,
  wordLiveGaps,
  type Clock,
} from '@boro/learning-engine';
import {
  bumpTokenVersion,
  countWordsByStatus,
  findAdminByEmail,
  findAdminById,
  insertAudit,
  pageAudit,
  findLearners,
  loadLearnerSummary,
  type LearnerMatch,
  listContent as listContentRows,
  listLessonExerciseTargets,
  listQualityItems,
  listWordQueue,
  loadAdminWord,
  loadWordLiveSnapshot,
  reviewWord as reviewWordRow,
  setContentStatus as setContentStatusRow,
  updateAdminWord,
  type AdminWordRow,
  type WordChangeOutcome,
  UNRANKED_WORD,
  type AdminRole,
  type Database,
} from '@boro/db';

import {
  AdminContentListResponse,
  AdminWordDetail,
  AdminWordQueueResponse,
  AdminWordReviewResponse,
  type AdminWordLiveGap,
  type AdminWordQueueQuery,
  type ApproveAdminWordRequest,
  type RejectAdminWordRequest,
  type UpdateAdminWordRequest,
  AuditListResponse,
  ContentQualityListResponse,
  SetContentStatusResponse,
  Uuid,
  type AdminContentKind,
  type AdminContentListQuery,
  type AuditQuery,
  type ContentQualityQuery,
  type SetContentStatusRequest,
  LearnerDetail,
  LearnerSearchResponse,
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
    // EXT-1 / DBQ11: refuse before any write when a lesson would go live with an
    // exercise that has nothing to remember. The rule lives in the engine; db only fetches.
    if (kind === 'lesson' && req.to === 'live') {
      const items = await listLessonExerciseTargets(this.db, id);
      const missing = items.filter(
        (e) => cardTargetOf({ senseId: e.senseId, skillId: e.skillId }) === null,
      );
      if (missing.length > 0) {
        throw new ValidationError(
          missing.map((e) => ({
            path: `exercises.${e.id}`,
            code: 'exercise_target_missing',
          })),
        );
      }
    }
    // NQ5: a word goes live only when it meets `09 §4.1`, by whichever route — the same
    // engine rule the word editor's approve applies.
    if (kind === 'word' && req.to === 'live') {
      const word = await loadWordLiveSnapshot(this.db, id);
      const missing = word === null ? [] : wordLiveGaps(word);
      if (missing.length > 0) {
        throw new AppError('WORD_NOT_READY', { fields: missing, meta: { wordId: id } });
      }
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

  /**
   * Finds learners for support (AQ25): a UUID matches the id, an `@` the email (exact,
   * case-insensitive), anything else a username prefix. At most 20. The search is
   * audited by KIND and match count — the query itself is never stored, so the log
   * holds no email or name someone typed.
   */
  async searchLearners(
    admin: AuthenticatedAdmin,
    q: string,
    meta: RequestMeta,
  ): Promise<LearnerSearchResponse> {
    this.secret();
    const match: LearnerMatch = Uuid.safeParse(q).success
      ? 'id'
      : q.includes('@')
        ? 'email'
        : 'username';
    const rows = await findLearners(this.db, { match, value: q, limit: 20 });
    await insertAudit(this.db, {
      actorId: admin.userId,
      action: 'learner.search',
      after: { match, results: rows.length },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return LearnerSearchResponse.parse({
      data: rows.map((r) => ({
        id: r.id,
        displayName: r.displayName,
        username: r.username,
        emailMasked: maskEmail(r.email),
        isGuest: r.isGuest,
        status: r.status,
        createdAt: new Date(r.createdAt).toISOString(),
        lastActiveAt: r.lastActiveAt === null ? null : new Date(r.lastActiveAt).toISOString(),
      })),
    });
  }

  /** One learner's standing (AQ25). Every view is audited against that learner. */
  async learnerDetail(
    admin: AuthenticatedAdmin,
    userId: string,
    meta: RequestMeta,
  ): Promise<LearnerDetail> {
    this.secret();
    const s = await loadLearnerSummary(this.db, userId);
    if (s === null) throw new NotFoundError('NOT_FOUND', { meta: { userId } });
    await insertAudit(this.db, {
      actorId: admin.userId,
      action: 'learner.view',
      entityType: 'user',
      entityId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return LearnerDetail.parse({
      id: s.id,
      displayName: s.displayName,
      username: s.username,
      email: s.email,
      isGuest: s.isGuest,
      status: s.status,
      createdAt: new Date(s.createdAt).toISOString(),
      lastActiveAt: s.lastActiveAt === null ? null : new Date(s.lastActiveAt).toISOString(),
      level: { band: s.band, subLevel: s.subLevel },
      totals: {
        xp: s.xp,
        pearls: s.pearls,
        lessonsCompleted: s.lessonsCompleted,
        openMistakes: s.openMistakes,
      },
      streak: {
        current: s.streakCurrent,
        longest: s.streakLongest,
        lastActiveDate: s.streakLastActiveDate,
      },
      forest: { trees: s.trees, maturedWords: s.maturedWords },
    });
  }

  /**
   * Flagged live exercises, most attempts first (`20 §5.3` screen 2, `09 §5.2`).
   * Reading it is not audited: it changes nothing. `flags` comes from the engine,
   * and the SQL filter uses the same `CONTENT_QUALITY` cuts.
   */
  async listQuality(q: ContentQualityQuery): Promise<ContentQualityListResponse> {
    this.secret();
    const after = q.cursor === undefined ? null : decodeQualityCursor(q.cursor);
    const rows = await listQualityItems(this.db, {
      limit: q.limit + 1,
      after,
      flag: q.flag,
      thresholds: CONTENT_QUALITY,
    });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return ContentQualityListResponse.parse({
      data: page.map((r) => ({
        exerciseId: r.exerciseId,
        lessonId: r.lessonId,
        type: r.type,
        attempts: r.attempts,
        correctRate: r.correctRate,
        medianElapsedMs: r.medianElapsedMs,
        irtDiscrimination: r.irtDiscrimination,
        flags: qualityFlags({
          attempts: r.attempts,
          correctRate: r.correctRate,
          irtDiscrimination: r.irtDiscrimination,
        }),
      })),
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeQualityCursor({ attempts: last.attempts, id: last.exerciseId })
          : null,
    });
  }

  /**
   * The word editor's queue (T-071, AQ33): one status, most frequent first, keyset.
   * Reading is not audited — it changes nothing. `total` feeds the progress counter.
   */
  async wordQueue(q: AdminWordQueueQuery): Promise<AdminWordQueueResponse> {
    this.secret();
    const after = q.cursor === undefined ? null : decodeWordCursor(q.cursor);
    const [rows, total] = await Promise.all([
      listWordQueue(this.db, { status: q.status, limit: q.limit + 1, after }),
      countWordsByStatus(this.db, q.status),
    ]);
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return AdminWordQueueResponse.parse({
      data: page,
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeWordCursor({ rank: last.frequencyRank ?? UNRANKED_WORD, id: last.id })
          : null,
      total,
    });
  }

  /** One word, whole (T-071, AQ33). 404 when there is none. */
  async word(id: string): Promise<AdminWordDetail> {
    this.secret();
    const row = await loadAdminWord(this.db, id);
    if (row === null) throw new NotFoundError('NOT_FOUND', { meta: { wordId: id } });
    return toWordDetail(row);
  }

  /**
   * Edits a word's fields (T-071, AQ33). Whether this admin may edit a word in its
   * CURRENT status is the engine's `canEditContent` (P101: editing live content is a
   * publish, so reviewers and admins only); the database checks the version and writes
   * the change and its audit row in one transaction. Returns the word as it now is.
   */
  async updateWord(
    admin: AuthenticatedAdmin,
    id: string,
    req: UpdateAdminWordRequest,
    meta: RequestMeta,
  ): Promise<AdminWordDetail> {
    this.secret();
    const out = await updateAdminWord(this.db, {
      wordId: id,
      expectedUpdatedAt: req.expectedUpdatedAt,
      mayEdit: (status) => canEditContent(admin.roles, status),
      edit: {
        cefr: req.cefr,
        band: req.band,
        ipaGb: req.ipaGb,
        ipaUs: req.ipaUs,
        wordFamily: req.wordFamily,
        senses: req.senses ?? [],
        examples: req.examples ?? [],
      },
      actor: { actorId: admin.userId, ip: meta.ip, userAgent: meta.userAgent },
    });
    throwOnWordOutcome(out, id);
    return this.word(id);
  }

  /**
   * Approves (in_review → live) or rejects (in_review → draft) a word (T-071, AQ33).
   * The move is `canTransition`'s, so only a reviewer, an admin or the owner approves
   * (I6). The audit row is the review record: who, when, the note (P101); the word's
   * `reviewed_by` / `reviewed_at` / `reviewer_note` repeat them (DBQ12 (a)). Approve
   * also needs the word to meet `09 §4.1`'s definition of live — the engine's
   * `wordLiveGaps`, judged under the row lock — or it is `WORD_NOT_READY` with each
   * missing item as a field (NQ5).
   */
  async reviewWord(
    admin: AuthenticatedAdmin,
    id: string,
    decision: 'approve' | 'reject',
    req: ApproveAdminWordRequest | RejectAdminWordRequest,
    meta: RequestMeta,
  ): Promise<AdminWordReviewResponse> {
    this.secret();
    const move = canTransition(admin.roles, 'in_review', decision === 'approve' ? 'live' : 'draft');
    if (!move.ok) throw new ForbiddenError('FORBIDDEN');
    const out = await reviewWordRow(this.db, {
      wordId: id,
      decision,
      expectedUpdatedAt: req.expectedUpdatedAt,
      mnemonicIds: 'mnemonicIds' in req ? req.mnemonicIds : [],
      note: req.note ?? null,
      actor: { actorId: admin.userId, ip: meta.ip, userAgent: meta.userAgent },
      liveGaps: wordLiveGaps,
    });
    if (out.kind === 'not_ready') {
      throw new AppError('WORD_NOT_READY', { fields: out.missing, meta: { wordId: id } });
    }
    if (out.kind !== 'reviewed') {
      throwOnWordOutcome(out, id);
      throw new Error('unreachable: a word review outcome was not handled');
    }
    return AdminWordReviewResponse.parse({
      id,
      status: out.status,
      updatedAt: iso(out.updatedAt),
      review: { ...out.review, at: iso(out.review.at) },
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

/** The engine's gap codes are the contract's: one added to the engine alone fails here. */
WORD_LIVE_GAP_CODES satisfies readonly AdminWordLiveGap[];

function encodeKeysetCursor(c: { at: string; id: string }): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

/** Postgres `timestamptz` text → ISO 8601 UTC with milliseconds, as the contract says. */
function iso(at: string): string {
  return new Date(at).toISOString();
}

function toWordDetail(w: AdminWordRow): AdminWordDetail {
  return AdminWordDetail.parse({
    ...w,
    updatedAt: iso(w.updatedAt),
    senses: w.senses.map((s) => ({
      ...s,
      mnemonics: s.mnemonics.map((m) => ({
        ...m,
        reviewedAt: m.reviewedAt === null ? null : iso(m.reviewedAt),
      })),
    })),
    lastReview: w.lastReview === null ? null : { ...w.lastReview, at: iso(w.lastReview.at) },
  });
}

/** Maps a refused word change to its typed error; `changed` / `unchanged` pass. */
function throwOnWordOutcome(
  out: WordChangeOutcome | { readonly kind: 'reviewed' },
  wordId: string,
): void {
  switch (out.kind) {
    case 'not_found':
      throw new NotFoundError('NOT_FOUND', { meta: { wordId } });
    case 'forbidden':
      throw new ForbiddenError('FORBIDDEN', { meta: { wordId, status: out.status } });
    case 'stale':
      throw new ConflictError('CONFLICT', {
        meta: { wordId, status: out.status, updatedAt: out.updatedAt },
      });
    case 'invalid':
      throw new ValidationError(out.fields);
    default:
      return;
  }
}

function encodeWordCursor(c: { rank: number; id: string }): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

/** An unreadable cursor is the caller's mistake: 422, never a 500. */
function decodeWordCursor(raw: string): { rank: number; id: string } {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      rank?: unknown;
      id?: unknown;
    };
    if (
      typeof c.rank === 'number' &&
      Number.isInteger(c.rank) &&
      typeof c.id === 'string' &&
      Uuid.safeParse(c.id).success
    ) {
      return { rank: c.rank, id: c.id };
    }
  } catch {
    // fall through
  }
  throw new AppError('VALIDATION_FAILED', { detail: 'cursor is not a keyset cursor' });
}

function encodeQualityCursor(c: { attempts: number; id: string }): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

/** An unreadable cursor is the caller's mistake: 422, never a 500. */
function decodeQualityCursor(raw: string): { attempts: number; id: string } {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      attempts?: unknown;
      id?: unknown;
    };
    if (
      typeof c.attempts === 'number' &&
      Number.isInteger(c.attempts) &&
      typeof c.id === 'string' &&
      Uuid.safeParse(c.id).success
    ) {
      return { attempts: c.attempts, id: c.id };
    }
  } catch {
    // fall through
  }
  throw new AppError('VALIDATION_FAILED', { detail: 'cursor is not a keyset cursor' });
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

/**
 * `a***@example.com` (AQ25): the first character and the domain — enough for "is this
 * your address?", not enough to read it off a list.
 */
export function maskEmail(email: string | null): string | null {
  if (email === null) return null;
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}
