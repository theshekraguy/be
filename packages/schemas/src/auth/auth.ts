import { z } from 'zod';
import { Band, DailyGoalRef, IsoDateTime, Locale, Uuid } from './authRefs.js';

/** Auth — `05 §7`, narrowed by `20 §3.1` to Google Sign-In and email/password. */

/** `20 §3.1`: no phone OTP in v0.1 — SMS costs money per message and needs a BD
 *  gateway contract. The `phone` variant is deliberately absent, not forgotten. */
export const AuthMethod = z.enum(['email_password', 'google', 'guest']);
export type AuthMethod = z.infer<typeof AuthMethod>;

/** Zod 4: `z.email()` replaces `z.string().email()`. */
export const Email = z.email().max(254).toLowerCase();

/**
 * Minimum 8 characters (`05 §7.1`, AQ11, founder 2026-11-17) rather than a
 * composition rule — NIST SP 800-63B: length beats forced symbols, which push people
 * to "Password1!". The breached-password check (HIBP) is v0.2.
 */
export const Password = z.string().min(8).max(128);

/**
 * `05 §16` AQ12 (founder, 2026-11-17): the client says what it is, so `devices.platform`
 * is true once an iOS or web client exists. Optional; v0.1 is Android-only (`20 §1`).
 */
export const Platform = z.enum(['android', 'ios', 'web']);
export type Platform = z.infer<typeof Platform>;

export const RegisterRequest = z.object({
  email: Email,
  password: Password,
  displayName: z.string().min(1).max(40),
  locale: Locale.default('bn'),
  /** Lets a guest's progress be merged in one step (`03 ON-6`). */
  deviceInstallId: Uuid,
  platform: Platform.default('android'),
});

export const LoginRequest = z.object({
  email: Email,
  password: Password,
  deviceInstallId: Uuid,
  platform: Platform.default('android'),
});

export const GoogleSignInRequest = z.object({
  idToken: z.string().min(1),
  deviceInstallId: Uuid,
  platform: Platform.default('android'),
});

export const GuestStartRequest = z.object({
  deviceInstallId: Uuid,
  locale: Locale.default('bn'),
  platform: Platform.default('android'),
});

/**
 * `03 ON-6`: idempotent on `device_install_id`, so a retried merge is a no-op.
 *
 * NOT USED by T-020. DBQ6 settled on upgrading the guest IN PLACE, and the guest is
 * identified by its own access token on `register` / `google` — a `guestUserId` in a
 * body proves nothing about who holds it. Kept rather than removed because removing
 * a schema export is a contract change (CLAUDE.md §3.5).
 */
export const MergeGuestRequest = z.object({ guestUserId: Uuid, deviceInstallId: Uuid });

export const TokenPair = z.object({
  /** `05 §7.2`: 15-minute access token. */
  accessToken: z.string().min(1),
  accessExpiresAt: IsoDateTime,
  /** Rotates on every use; reuse is detected and invalidates the family. */
  refreshToken: z.string().min(1),
  refreshExpiresAt: IsoDateTime,
});
export type TokenPair = z.infer<typeof TokenPair>;

export const RefreshRequest = z.object({
  refreshToken: z.string().min(1),
  deviceInstallId: Uuid,
  platform: Platform.default('android'),
});

/** Signs this device out: revokes the refresh-token family the token belongs to. */
export const LogoutRequest = z.object({ refreshToken: z.string().min(1) });

export type RegisterRequest = z.infer<typeof RegisterRequest>;
export type LoginRequest = z.infer<typeof LoginRequest>;
export type GoogleSignInRequest = z.infer<typeof GoogleSignInRequest>;
export type GuestStartRequest = z.infer<typeof GuestStartRequest>;
export type RefreshRequest = z.infer<typeof RefreshRequest>;
export type LogoutRequest = z.infer<typeof LogoutRequest>;

export const SessionUser = z.object({
  id: Uuid,
  email: Email.nullable(),
  displayName: z.string(),
  isGuest: z.boolean(),
  locale: Locale,
  /** I10: minors get a restricted social surface. */
  isMinor: z.boolean(),
  band: Band,
  onboardingComplete: z.boolean(),
  placementComplete: z.boolean(),
  createdAt: IsoDateTime,
});
export type SessionUser = z.infer<typeof SessionUser>;

export const AuthResponse = z.object({ user: SessionUser, tokens: TokenPair });
export type AuthResponse = z.infer<typeof AuthResponse>;

/** `03 ON-2`,`ON-3`: goal sets home copy only; daily goal sets the XP target. */
export const OnboardingRequest = z.object({
  reason: z.enum(['job', 'study_abroad', 'exam', 'travel', 'self_improvement']),
  dailyGoal: DailyGoalRef,
  /** `03 ON-7`: asked at the right moment, not at first launch. */
  notificationsAllowed: z.boolean().optional(),
});

export const UserSettings = z.object({
  locale: Locale,
  /** `04 §4.3`: Bangla numerals are a setting; money is always Latin digits with ৳. */
  banglaNumerals: z.boolean(),
  dataSaver: z.boolean(),
  /** `04 §7.3`: auto-detected on a low-end device, and overridable. */
  liteMode: z.boolean(),
  liteModeAuto: z.boolean(),
  audioQuality: z.enum(['low', 'high']),
  haptics: z.boolean(),
  reduceMotion: z.boolean(),
  theme: z.enum(['system', 'light', 'dark']),
  /** Super only, max 14 days/year (`07 §9.3`). Null in v0.1. */
  vacationUntil: IsoDateTime.nullable(),
  leaderboardOptIn: z.boolean(),
  quietHours: z.object({
    startHourLocal: z.number().int().min(0).max(23),
    endHourLocal: z.number().int().min(0).max(23),
  }),
});
export type UserSettings = z.infer<typeof UserSettings>;

/** `03 ON-10` / `05 §10`: self-serve, and a Play policy requirement. */
export const DeletionRequest = z.object({
  confirmText: z.literal('DELETE'),
  reason: z.string().max(500).optional(),
});
export type DeletionRequest = z.infer<typeof DeletionRequest>;
export const ExportRequest = z.object({ format: z.enum(['json', 'csv']).default('json') });
