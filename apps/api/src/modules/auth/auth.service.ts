import { randomUUID } from 'node:crypto';
import {
  addDays,
  buildReport,
  dailyGoalFromXp,
  dailyGoalXp,
  liveStreakLength,
  localDate,
  rankBadge,
  REPORT,
  reportBounds,
  startOfLocalDayUtc,
  type Clock,
} from '@boro/learning-engine';
import type {
  Platform,
  AuthResponse,
  GoogleSignInRequest,
  GuestStartRequest,
  LoginRequest,
  LogoutRequest,
  OnboardingRequest,
  RefreshRequest,
  RegisterRequest,
  SessionUser,
  TokenPair,
  UpdateSettingsRequest,
  ReportPeriod,
} from '@boro/schemas';
import { ExportBundle, ProgressResponse, ReportResponse, UserSettings } from '@boro/schemas';
import {
  createAccount,
  findRefreshToken,
  findSessionUser,
  saveOnboarding,
  getSettings,
  updateSettings,
  anonymiseUser,
  exportLearnerData,
  loadProgress,
  loadReport,
  findUserByEmail,
  linkIdentity,
  findUserById,
  findUserByIdentity,
  insertRefreshToken,
  revokeAllSessions,
  revokeRefreshFamily,
  rotateRefreshToken,
  upgradeGuest,
  upsertDevice,
  type AuthUserRow,
  type GuestUpgrade,
  type UpgradeGuestResult,
  type Database,
  type SessionUserRow,
} from '@boro/db';
import type { GoogleVerifier } from '@boro/identity';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  RateLimitedError,
  UnauthenticatedError,
} from '../../common/errors/app-error.js';
import { hashPassword, verifyPassword } from './password.js';
import { AUTH_LIMITS, createLimiter } from './rate-limit.js';
import { hashRefreshToken, newRefreshToken, type TokenIssuer } from './tokens.js';

/** Who an authenticated request is acting as. Set by `AuthGuard`. */
export interface AuthenticatedLearner {
  readonly userId: string;
  /** The refresh-token family the access token belongs to. */
  readonly sessionId: string;
  readonly createdAt: string;
}

export interface AuthServiceConfig {
  readonly refreshTtlSeconds: number;
}

/**
 * Sign-up, sign-in, token rotation and sign-out — ring 2. `05 §7`, narrowed by
 * `20 §3.1` to Google Sign-In and email/password.
 *
 * It decides the ORDER of things and the security policy (when a token counts as
 * reused, what a deleted account may do). Hashing lives in `password.ts`, minting in
 * `tokens.ts`, persistence in `packages/db`, and Google in `packages/identity`.
 */
export class AuthService {
  private readonly loginPerIp = createLimiter(AUTH_LIMITS.loginPerIp);
  private readonly failuresPerAccount = createLimiter(AUTH_LIMITS.failuresPerAccount);
  private readonly registerPerIp = createLimiter(AUTH_LIMITS.registerPerIp);
  private readonly guestPerIp = createLimiter(AUTH_LIMITS.guestPerIp);

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly tokens: TokenIssuer,
    /** Null when `GOOGLE_CLIENT_IDS` is unset: Google sign-in answers 503. */
    private readonly google: GoogleVerifier | null,
    private readonly cfg: AuthServiceConfig,
  ) {}

  /**
   * Starts — or resumes — the guest bound to this install (`03 ON-6`, DBQ6).
   *
   * Idempotent on `deviceInstallId`: a retry, or a relaunch that lost its tokens,
   * gets a new session for the SAME guest rather than a second one. The install id is
   * therefore the guest's only credential. That is acceptable for a guest — it is a
   * random UUID that never leaves the device except to this API — and it stops being
   * a credential the moment the guest is upgraded, because `upgradeGuest` deletes the
   * `guest` identity.
   */
  async startGuest(req: GuestStartRequest, ip: string): Promise<AuthResponse> {
    const now = this.clock.now();
    this.throttle(this.guestPerIp.hit(ip, now));

    const existing = await this.findGuest(req.deviceInstallId);
    if (existing !== null) return this.issueSession(existing.id, req, now);

    const created = await createAccount(this.db, {
      email: null,
      passwordHash: null,
      emailVerifiedAt: null,
      // `user_profiles.display_name` is NOT NULL. The client shows its own placeholder
      // until onboarding asks for a name — as for a Google account with no name.
      displayName: '',
      uiLocale: toUiLocale(req.locale),
      identity: { provider: 'guest', providerUid: req.deviceInstallId },
      isGuest: true,
    });
    if (created.kind === 'created') {
      return this.issueSession(created.userId, req, now);
    }
    // Two first launches raced on one install (a double tap, a retry): use the winner.
    const winner = await this.findGuest(req.deviceInstallId);
    if (winner === null) throw new AppError('INTERNAL', { detail: 'guest identity vanished' });
    return this.issueSession(winner.id, req, now);
  }

  /**
   * Creates an email/password account — or, when the caller is signed in as a guest,
   * turns THAT guest into the account in place, keeping everything it earned (DBQ6).
   */
  async register(
    req: RegisterRequest,
    ip: string,
    caller: AuthenticatedLearner | null = null,
  ): Promise<AuthResponse> {
    const now = this.clock.now();
    this.throttle(this.registerPerIp.hit(ip, now));
    const passwordHash = await hashPassword(req.password);

    if (caller !== null) {
      const upgraded = await this.upgrade(caller, {
        email: req.email,
        passwordHash,
        // No email is sent in v0.1 (`20 §5`), so nothing can verify it yet.
        emailVerifiedAt: null,
        displayName: req.displayName,
        identity: { provider: 'email', providerUid: req.email },
        now,
      });
      if (upgraded.kind === 'upgraded') {
        return this.issueSession(caller.userId, req, now);
      }
      if (upgraded.kind === 'email_taken') throw new ConflictError('EMAIL_ALREADY_REGISTERED');
      // `not_guest`: the caller is a full account already — most likely a retry of an
      // upgrade that committed. Fall through; the replay check below recognises it.
    }

    const created = await createAccount(this.db, {
      email: req.email,
      passwordHash,
      emailVerifiedAt: null,
      displayName: req.displayName,
      uiLocale: toUiLocale(req.locale),
      identity: { provider: 'email', providerUid: req.email },
    });
    if (created.kind === 'created') {
      return this.issueSession(created.userId, req, now);
    }

    // A retried upgrade whose first response was lost: the email now belongs to the
    // caller's own account. `03 ON-6` asks for idempotency, so answer it as a sign-in
    // — but only with the password, so a leftover guest token alone proves nothing.
    if (caller !== null) {
      const owner = await findUserByEmail(this.db, req.email);
      if (owner?.id === caller.userId && (await verifyPassword(owner.passwordHash, req.password))) {
        assertUsable(owner);
        return this.issueSession(owner.id, req, now);
      }
    }
    throw new ConflictError('EMAIL_ALREADY_REGISTERED');
  }

  async login(req: LoginRequest, ip: string): Promise<AuthResponse> {
    const now = this.clock.now();
    this.throttle(this.loginPerIp.hit(ip, now));
    // Checked BEFORE the password, so a locked account cannot be used as an oracle.
    const locked = this.failuresPerAccount.blocked(req.email, now);
    if (locked.blocked) throw new RateLimitedError(locked.retryAfterSeconds);

    const user = await findUserByEmail(this.db, req.email);
    // Always verifies — against a dummy hash when the email is unknown — so the
    // response time does not reveal which emails have accounts (`05 §7.3`).
    const ok = await verifyPassword(user?.passwordHash ?? null, req.password);
    if (user === null || !ok) {
      this.failuresPerAccount.hit(req.email, now);
      throw new UnauthenticatedError('CREDENTIALS_INVALID');
    }
    this.failuresPerAccount.reset(req.email);
    assertUsable(user);
    return this.issueSession(user.id, req, now);
  }

  /**
   * Signs in (or up) with Google. A Google account that already exists always wins:
   * a guest who signs into it keeps that account and the guest row is left as it is
   * (DBQ6 — the app warns before it calls this). A NEW Google account, from a guest,
   * upgrades that guest in place.
   */
  async signInWithGoogle(
    req: GoogleSignInRequest,
    ip: string,
    caller: AuthenticatedLearner | null = null,
  ): Promise<AuthResponse> {
    const now = this.clock.now();
    this.throttle(this.loginPerIp.hit(ip, now));
    if (this.google === null) {
      throw new AppError('SERVICE_UNAVAILABLE', { detail: 'GOOGLE_CLIENT_IDS is not configured' });
    }

    const verified = await this.google(req.idToken);
    if (verified.kind === 'unavailable') {
      throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Google keys unreachable' });
    }
    if (verified.kind === 'invalid') {
      throw new UnauthenticatedError('GOOGLE_TOKEN_INVALID', { meta: { reason: verified.reason } });
    }
    const g = verified.identity;

    const existing = await findUserByIdentity(this.db, 'google', g.sub);
    if (existing !== null) {
      assertUsable(existing);
      return this.issueSession(existing.id, req, now);
    }

    // A new account is keyed on the email, so Google must vouch for it — otherwise
    // anyone could squat a victim's address and lock them out of signing up.
    if (!g.emailVerified) {
      throw new UnauthenticatedError('GOOGLE_TOKEN_INVALID', {
        meta: { reason: 'email_unverified' },
      });
    }

    if (caller !== null) {
      const upgraded = await this.upgrade(caller, {
        email: g.email,
        passwordHash: null,
        emailVerifiedAt: new Date(now).toISOString(),
        // A guest's name is '' until onboarding; Google's, when it has one, is better.
        displayName: g.name,
        identity: { provider: 'google', providerUid: g.sub },
        now,
      });
      if (upgraded.kind === 'upgraded') {
        return this.issueSession(caller.userId, req, now);
      }
      if (upgraded.kind === 'email_taken') {
        // A guest cannot take over an existing account's email (DBQ6); the learner
        // signs in with that account's password and links Google from there (AQ8).
        throw new ConflictError('EMAIL_ALREADY_REGISTERED');
      }
      if (upgraded.kind === 'not_guest') {
        // `05 §16` AQ8 (founder, 2026-11-17): a learner signed in with their password
        // links Google — the password proves the account, the ID token proves Google.
        // Only to the account that owns Google's verified email (delegated to Claude):
        // linking a different address would let one account collect another's sign-in.
        const owner = await findUserByEmail(this.db, g.email);
        if (owner === null || owner.id !== caller.userId) throw new ConflictError('CONFLICT');
        if (
          await linkIdentity(this.db, caller.userId, { provider: 'google', providerUid: g.sub })
        ) {
          return this.issueSession(caller.userId, req, now);
        }
        // Lost a race to another link of this identity: the ordinary path finds its owner.
      }
      // `not_guest` or `identity_taken`: another request got there first. The ordinary
      // path below finds whichever account now owns this Google identity.
    }

    const created = await createAccount(this.db, {
      email: g.email,
      passwordHash: null,
      emailVerifiedAt: new Date(now).toISOString(),
      displayName: g.name ?? '',
      uiLocale: toUiLocale('bn'),
      identity: { provider: 'google', providerUid: g.sub },
    });
    if (created.kind !== 'created') {
      // Two first sign-ins raced and the other one created the account: use it.
      //
      // This has to be checked on `email_taken` too, not only `identity_taken`.
      // `createAccount` inserts `users` before `auth_identities`, so two racers with
      // the same Google account collide on the EMAIL first — the identity insert is
      // never reached. Found by the race test in `auth.spec.ts`.
      const winner = await findUserByIdentity(this.db, 'google', g.sub);
      if (winner !== null) {
        assertUsable(winner);
        return this.issueSession(winner.id, req, now);
      }
      if (created.kind === 'identity_taken') {
        throw new AppError('INTERNAL', { detail: 'google identity vanished' });
      }
    }
    if (created.kind === 'email_taken') {
      // The email already has a password account. Linking automatically would hand
      // that account to whoever registered the address first — v0.1 cannot verify
      // emails (`20 §5`). `05 §16` AQ8: the client says "sign in with your password to
      // connect Google", and the signed-in call above links it.
      throw new ConflictError('EMAIL_ALREADY_REGISTERED');
    }
    return this.issueSession(created.userId, req, now);
  }

  /**
   * Rotates a refresh token (`05 §7.2`). Presenting one that was already rotated is
   * a REUSE — someone else has a copy — so the whole family is revoked and every
   * device holding it must sign in again.
   */
  async refresh(req: RefreshRequest): Promise<TokenPair> {
    const now = this.clock.now();
    const at = new Date(now).toISOString();
    const row = await findRefreshToken(this.db, hashRefreshToken(req.refreshToken));

    if (row === null || row.revokedAt !== null) throw new UnauthenticatedError('UNAUTHENTICATED');
    if (row.rotatedAt !== null) {
      // TODO(spec): `05 §7.2` also says "notify the user". There is no notification
      // channel in v0.1 beyond push (T-055) — `05 §16` AQ9.
      await revokeRefreshFamily(this.db, row.familyId, 'reuse_detected', at);
      throw new UnauthenticatedError('TOKEN_REUSED');
    }
    if (Date.parse(row.expiresAt) <= now) throw new UnauthenticatedError('UNAUTHENTICATED');
    if (row.deviceInstallId !== req.deviceInstallId) {
      // A token presented from a device it was not issued to is a stolen token.
      await revokeRefreshFamily(this.db, row.familyId, 'device_mismatch', at);
      throw new UnauthenticatedError('UNAUTHENTICATED');
    }

    const user = await findUserById(this.db, row.userId);
    if (user === null) throw new UnauthenticatedError('UNAUTHENTICATED');
    assertUsable(user);

    const refreshToken = newRefreshToken();
    const refreshExpiresAt = new Date(now + this.cfg.refreshTtlSeconds * 1000).toISOString();
    const rotated = await rotateRefreshToken(this.db, row.id, {
      userId: row.userId,
      familyId: row.familyId,
      tokenHash: hashRefreshToken(refreshToken),
      // `row.deviceId` is non-null here: the install-id check above passed.
      deviceId: row.deviceId as string,
      issuedAt: at,
      expiresAt: refreshExpiresAt,
    });
    if (!rotated) {
      // Lost a race with a concurrent use of the same token: that IS a reuse.
      await revokeRefreshFamily(this.db, row.familyId, 'reuse_detected', at);
      throw new UnauthenticatedError('TOKEN_REUSED');
    }

    const profile = await this.sessionUserRow(row.userId);
    const access = await this.mintAccess(user, profile, row.familyId, now);
    return {
      accessToken: access.token,
      accessExpiresAt: new Date(access.expiresAtMs).toISOString(),
      refreshToken,
      refreshExpiresAt,
    };
  }

  /** Signs this device out. Unknown or already-revoked tokens are not an error. */
  async logout(req: LogoutRequest): Promise<void> {
    const row = await findRefreshToken(this.db, hashRefreshToken(req.refreshToken));
    if (row === null || row.revokedAt !== null) return;
    await revokeRefreshFamily(
      this.db,
      row.familyId,
      'logout',
      new Date(this.clock.now()).toISOString(),
    );
  }

  /** `05 §7.2`: revokes every refresh token AND invalidates live access tokens. */
  async logoutEverywhere(learner: AuthenticatedLearner): Promise<void> {
    await revokeAllSessions(
      this.db,
      learner.userId,
      'logout_all',
      new Date(this.clock.now()).toISOString(),
    );
  }

  /**
   * `03 ON-10`, T-058: self-serve account deletion by anonymisation (DBQ5). Immediate —
   * stricter than `05 §10`'s 30 days. Learning ledgers keep the now-anonymous id (I4).
   * The caller's own access token stops working in the same transaction.
   */
  async deleteAccount(learner: AuthenticatedLearner): Promise<void> {
    const at = new Date(this.clock.now()).toISOString();
    const done = await anonymiseUser(this.db, learner.userId, at);
    if (!done) throw new AppError('ACCOUNT_DELETED');
  }

  /** `03 ON-10`, `05 §10`, T-058: everything this learner owns, as one JSON bundle. */
  async exportData(learner: AuthenticatedLearner): Promise<ExportBundle> {
    const data = await exportLearnerData(this.db, learner.userId);
    if (data === null) throw new AppError('ACCOUNT_DELETED');
    const {
      account,
      totalXp,
      pearls,
      streak,
      lessons,
      trees,
      achievements,
      srsCards,
      wordJournal,
    } = data;
    return parseExport({
      exportedAt: new Date(this.clock.now()).toISOString(),
      account,
      progress: { totalXp, pearls, streak, lessons, trees, achievements },
      srsCards,
      wordJournal,
      notes: [],
      certificates: [],
    });
  }

  /** `GET /v1/me/progress` (T-036): the learner day. The streak shown is as of today (P55). */
  async progress(
    learner: AuthenticatedLearner,
    tzOffsetMinutes: number,
  ): Promise<ProgressResponse> {
    const nowMs = this.clock.now();
    const today = localDate(nowMs, tzOffsetMinutes);
    const p = await loadProgress(this.db, {
      userId: learner.userId,
      localDate: today,
      nowIso: new Date(nowMs).toISOString(),
    });
    const s = p.streak;
    const live =
      s === null
        ? 0
        : liveStreakLength(
            {
              currentLength: s.currentLength,
              longestLength: s.longestLength,
              lastActiveDate: s.lastActiveDate,
              freezesHeld: s.freezesHeld,
              frozeYesterday: false,
              brokenAt: null,
              repairAvailableUntilMs: null,
              previousLengthForRepair: s.previousLengthForRepair,
              lastFreeRepairDate: null,
            },
            today,
          );
    return parseProgress({
      date: today,
      today: { ...p.today, goalXp: p.today.goalXp ?? dailyGoalXp('regular') },
      streak: {
        currentLength: live,
        longestLength: s?.longestLength ?? 0,
        lastActiveDate: s?.lastActiveDate ?? null,
        freezesHeld: s?.freezesHeld ?? 0,
        frozeYesterday: false,
        repairAvailableUntil: s?.repairAvailableUntil ?? null,
        previousLengthForRepair: s?.previousLengthForRepair ?? null,
        extendedToday: s?.lastActiveDate === today,
      },
      pearls: p.pearls,
      totalXp: p.totalXp,
      dueReviews: p.dueReviews,
      nextLessonId: p.nextLessonId,
      // Every learner gets a profile row at sign-up, so a missing one fails the contract
      // check below as our bug (P16). The rank is derived, never stored (`04 §1.2.2`, AQ17).
      level:
        p.level === null ? null : { ...p.level, rank: rankBadge(p.level.band, p.level.subLevel) },
    });
  }

  /**
   * `GET /v1/me/report` (T-051, AQ27). Read-only — nothing is awarded, so no
   * idempotency key. Guests may call it. The arithmetic is `buildReport`.
   */
  async report(
    learner: AuthenticatedLearner,
    period: ReportPeriod,
    tzOffsetMinutes: number,
  ): Promise<ReportResponse> {
    const today = localDate(this.clock.now(), tzOffsetMinutes);
    const bounds = reportBounds(period, today);
    const fromMs = startOfLocalDayUtc(bounds.from, tzOffsetMinutes);
    const toMs = startOfLocalDayUtc(addDays(bounds.to, 1), tzOffsetMinutes);
    // Milliseconds in an hour. The margin itself lives on `REPORT`, not here.
    const marginMs = REPORT.fetchMarginHours * 3_600_000;
    const rows = await loadReport(this.db, {
      userId: learner.userId,
      from: bounds.from,
      to: bounds.to,
      fromIso: new Date(fromMs).toISOString(),
      toIso: new Date(toMs).toISOString(),
      widenedFromIso: new Date(fromMs - marginMs).toISOString(),
      widenedToIso: new Date(toMs + marginMs).toISOString(),
    });
    return parseReport(
      buildReport({
        period,
        today,
        tzOffsetMinutes,
        xp: rows.xp,
        sessions: rows.sessions.map((s) => ({
          startedAtMs: new Date(s.startedAt).getTime(),
          completedAtMs: new Date(s.completedAt).getTime(),
          tzOffsetMinutes: s.tzOffsetMinutes,
        })),
        reviews: rows.reviews.map((r) => ({
          reviewedAtMs: new Date(r.reviewedAt).getTime(),
          rating: r.rating,
        })),
        wordSenseFirstReviews: rows.wordSenseFirstReviews.map((r) => ({
          reviewedAtMs: new Date(r.reviewedAt).getTime(),
        })),
        wordSenseCards: rows.wordSenseCards,
        abilities: rows.abilities,
        streak: rows.streak,
      }),
    );
  }

  async me(learner: AuthenticatedLearner): Promise<SessionUser> {
    return toSessionUser(await this.sessionUserRow(learner.userId));
  }

  /**
   * `POST /v1/me/onboarding` (T-021, AQ18): the reason and the daily goal. The XP target
   * comes from the engine, never from the client (I8). The goal applies to every local
   * day that has no XP row yet — a day already started keeps the goal it started with,
   * so its goal-met bonus cannot be re-earned by lowering the target mid-day.
   */
  async onboard(learner: AuthenticatedLearner, req: OnboardingRequest): Promise<SessionUser> {
    await saveOnboarding(this.db, learner.userId, {
      learningGoal: req.reason,
      dailyGoalXp: dailyGoalXp(req.dailyGoal),
    });
    return this.me(learner);
  }

  /** `GET /v1/me/settings` (T-057, AQ26). */
  async settings(learner: AuthenticatedLearner): Promise<UserSettings> {
    const row = await getSettings(this.db, learner.userId);
    // Every account is created with its settings row in one transaction (`createAccount`).
    if (row === null) throw new AppError('INTERNAL', { detail: 'user has no settings row' });
    // Parsed, not cast: most of these columns are free text in the database.
    return UserSettings.parse({
      locale: row.uiLocale.startsWith('en') ? 'en' : 'bn',
      audioVariety: row.audioVariety,
      numerals: row.numerals,
      dataSaver: row.dataSaver,
      audioQuality: row.audioQuality,
      liteMode: row.liteMode,
      theme: row.theme,
      soundEffects: row.soundEffects,
      haptics: row.haptics,
      dailyGoal: dailyGoalFromXp(row.dailyGoalXp),
    });
  }

  /**
   * `PATCH /v1/me/settings` (T-057, AQ26): any subset. Nothing is awarded, so no
   * `Idempotency-Key` — a replayed patch writes the same values. The XP target comes
   * from the engine (I8), and, as with onboarding, a day already started keeps its goal.
   */
  async updateSettings(
    learner: AuthenticatedLearner,
    req: UpdateSettingsRequest,
  ): Promise<UserSettings> {
    const { locale, dailyGoal, ...settings } = req;
    await updateSettings(this.db, learner.userId, {
      ...(locale === undefined ? {} : { uiLocale: toUiLocale(locale) }),
      ...(dailyGoal === undefined ? {} : { dailyGoalXp: dailyGoalXp(dailyGoal) }),
      settings,
    });
    return this.settings(learner);
  }

  /**
   * Checks an access token for `AuthGuard`. The signature and expiry are not enough:
   * `ver` must still match `users.token_version`, which is what makes
   * logout-everywhere take effect immediately rather than in fifteen minutes.
   */
  async authenticate(accessToken: string): Promise<AuthenticatedLearner> {
    const verified = await this.tokens.verifyAccess(accessToken, this.clock.now());
    if (verified.kind === 'expired') throw new UnauthenticatedError('TOKEN_EXPIRED');
    if (verified.kind === 'invalid') throw new UnauthenticatedError('UNAUTHENTICATED');

    const user = await findUserById(this.db, verified.claims.sub);
    if (user === null) throw new UnauthenticatedError('UNAUTHENTICATED');
    assertUsable(user);
    // A stale version means "your claims are out of date": the client refreshes. If
    // the refresh tokens were revoked too (logout-everywhere), that refresh fails.
    if (verified.claims.ver !== user.tokenVersion) throw new UnauthenticatedError('TOKEN_EXPIRED');

    return { userId: user.id, sessionId: verified.claims.sid, createdAt: user.createdAt };
  }

  /** The guest bound to an install, or null. Never a full account (see `upgradeGuest`). */
  private async findGuest(deviceInstallId: string): Promise<AuthUserRow | null> {
    const row = await findUserByIdentity(this.db, 'guest', deviceInstallId);
    if (row === null) return null;
    // `upgradeGuest` deletes the `guest` identity in the same transaction that clears
    // `is_guest`, so this cannot happen. If it ever does, an install id would sign
    // someone into a full account — refuse rather than issue that session.
    if (!row.isGuest)
      throw new AppError('INTERNAL', { detail: 'guest identity on a full account' });
    assertUsable(row);
    return row;
  }

  private async upgrade(
    caller: AuthenticatedLearner,
    u: Omit<GuestUpgrade, 'guestUserId' | 'at'> & { readonly now: number },
  ): Promise<UpgradeGuestResult> {
    const { now, ...rest } = u;
    return upgradeGuest(this.db, {
      ...rest,
      guestUserId: caller.userId,
      at: new Date(now).toISOString(),
    });
  }

  private async issueSession(
    userId: string,
    device: { readonly deviceInstallId: string; readonly platform: Platform },
    now: number,
  ): Promise<AuthResponse> {
    const at = new Date(now).toISOString();
    const user = await findUserById(this.db, userId);
    if (user === null) throw new AppError('INTERNAL', { detail: 'user vanished mid-sign-in' });
    const profile = await this.sessionUserRow(userId);

    const deviceId = await upsertDevice(this.db, {
      installId: device.deviceInstallId,
      userId,
      seenAt: at,
      platform: device.platform,
    });
    const familyId = randomUUID();
    const refreshToken = newRefreshToken();
    const refreshExpiresAt = new Date(now + this.cfg.refreshTtlSeconds * 1000).toISOString();
    await insertRefreshToken(this.db, {
      userId,
      familyId,
      tokenHash: hashRefreshToken(refreshToken),
      deviceId,
      issuedAt: at,
      expiresAt: refreshExpiresAt,
    });

    const access = await this.mintAccess(user, profile, familyId, now);
    return {
      user: toSessionUser(profile),
      tokens: {
        accessToken: access.token,
        accessExpiresAt: new Date(access.expiresAtMs).toISOString(),
        refreshToken,
        refreshExpiresAt,
      },
    };
  }

  private async mintAccess(
    user: AuthUserRow,
    profile: SessionUserRow,
    familyId: string,
    now: number,
  ): Promise<{ token: string; expiresAtMs: number }> {
    return this.tokens.signAccess(
      {
        sub: user.id,
        // `20 §4`: v0.1 has no paid tier. Entitlements arrive with T-056.
        tier: 'free',
        band: profile.band,
        roles: ['learner'],
        sid: familyId,
        ver: user.tokenVersion,
      },
      now,
    );
  }

  private async sessionUserRow(userId: string): Promise<SessionUserRow> {
    const row = await findSessionUser(this.db, userId);
    // Every account is created with its profile in one transaction (`createAccount`).
    if (row === null) throw new AppError('INTERNAL', { detail: 'user has no profile row' });
    return row;
  }

  private throttle(result: { allowed: boolean; retryAfterSeconds: number }): void {
    if (!result.allowed) throw new RateLimitedError(result.retryAfterSeconds);
  }
}

/** A deleted or suspended account may not sign in or use a token. */
function assertUsable(user: AuthUserRow): void {
  if (user.status === 'deleted') throw new AppError('ACCOUNT_DELETED');
  if (user.status === 'suspended') throw new ForbiddenError('FORBIDDEN');
}

/** `users.ui_locale` is a BCP 47 tag (`06 §2`, default `bn-BD`); the API speaks `bn`/`en`. */
function toUiLocale(locale: 'bn' | 'en'): string {
  return locale === 'en' ? 'en-BD' : 'bn-BD';
}

function toSessionUser(row: SessionUserRow): SessionUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    isGuest: row.isGuest,
    locale: row.uiLocale.startsWith('en') ? 'en' : 'bn',
    isMinor: row.isMinor,
    band: row.band,
    // Onboarding (T-021) records the learner's goal; its presence is the signal.
    onboardingComplete: row.learningGoal !== null,
    placementComplete: row.placementComplete,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

/** The server's own export must match the contract; a mismatch is our bug (P16). */
function parseExport(value: unknown): ExportBundle {
  const parsed = ExportBundle.safeParse(value);
  if (!parsed.success) {
    throw new AppError('INTERNAL', {
      detail: 'The export does not match its own contract',
      meta: { issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.code}`) },
    });
  }
  return parsed.data;
}

/** The server-built report must match the contract; a mismatch is our bug (P16). */
function parseReport(value: unknown): ReportResponse {
  const parsed = ReportResponse.safeParse(value);
  if (!parsed.success) {
    throw new AppError('INTERNAL', {
      detail: 'Report does not match its own contract',
      meta: { issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.code}`) },
    });
  }
  return parsed.data;
}

/** The server-built progress must match the contract; a mismatch is our bug (P16). */
function parseProgress(value: unknown): ProgressResponse {
  const parsed = ProgressResponse.safeParse(value);
  if (!parsed.success) {
    throw new AppError('INTERNAL', {
      detail: 'Progress does not match its own contract',
      meta: { issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.code}`) },
    });
  }
  return parsed.data;
}
