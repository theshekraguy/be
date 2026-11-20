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

/**
 * Why the learner is learning — `03 ON-2`, stored as `user_profiles.learning_goal` (`06 §2`).
 * AQ18: the five values are the docs' (`03`, `06`), not an earlier code-only list.
 */
export const LearningReason = z.enum(['exam', 'job', 'ielts', 'travel', 'general']);
export type LearningReason = z.infer<typeof LearningReason>;

/**
 * `POST /v1/me/onboarding` (AQ18): `03 ON-2` reason + `ON-3` daily goal. Sending it again
 * replaces both. The notification ask (`ON-7`) is NOT here — it comes after the first
 * lesson, through its own preference store.
 */
export const OnboardingRequest = z.object({
  reason: LearningReason,
  dailyGoal: DailyGoalRef,
});
export type OnboardingRequest = z.infer<typeof OnboardingRequest>;

/**
 * The learner's synced settings — `03 §14`, `06` `user_settings`, AQ26. The values are the
 * database's. v0.1 serves only what the MVP uses: no reminder time or quiet hours (no
 * push yet), no leaderboard or contact matching (no social), no vacation (Super).
 * Reduce motion is a DEVICE setting ("follows OS, overridable") and is not synced.
 */
export const UserSettings = z.object({
  locale: Locale,
  audioVariety: z.enum(['en-GB', 'en-US']),
  /** `04 §4.3`: Bangla numerals are a setting; money is always Latin digits with ৳. */
  numerals: z.enum(['latin', 'bengali']),
  dataSaver: z.enum(['off', 'on', 'wifi_only']),
  audioQuality: z.enum(['low', 'standard', 'high']),
  /** `04 §7.3`: `auto` lets each device decide from its own capability. */
  liteMode: z.enum(['auto', 'on', 'off']),
  theme: z.enum(['system', 'light', 'dark']),
  soundEffects: z.boolean(),
  haptics: z.boolean(),
  /** Null when the stored XP target is none of the four (a custom target). */
  dailyGoal: DailyGoalRef.nullable(),
});
export type UserSettings = z.infer<typeof UserSettings>;

/** `PATCH /v1/me/settings`: any subset; at least one field. `dailyGoal` cannot be cleared. */
export const UpdateSettingsRequest = UserSettings.omit({ dailyGoal: true })
  .extend({ dailyGoal: DailyGoalRef })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one setting' });
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequest>;

/** `03 ON-10` / `05 §10`: self-serve, and a Play policy requirement. */
export const DeletionRequest = z.object({
  confirmText: z.literal('DELETE'),
  reason: z.string().max(500).optional(),
});
export type DeletionRequest = z.infer<typeof DeletionRequest>;
/**
 * `03 ON-10`, `05 §10`: the learner's own data, as one JSON bundle. v0.1 exports JSON
 * only (T-058, delegated to Claude): a multi-section CSV would need a zip, and nothing
 * asked for one.
 */
export const ExportRequest = z.object({ format: z.enum(['json']).default('json') });

/** `05 §10`: profile, progress, SRS cards, notes, word journal, certificates. */
export const ExportBundle = z.object({
  exportedAt: IsoDateTime,
  account: z.object({
    id: Uuid,
    email: z.string().nullable(),
    displayName: z.string(),
    locale: z.string(),
    isGuest: z.boolean(),
    createdAt: IsoDateTime,
  }),
  progress: z.object({
    totalXp: z.number().int().min(0),
    pearls: z.number().int().min(0),
    streak: z.object({
      current: z.number().int().min(0),
      longest: z.number().int().min(0),
    }),
    lessons: z.array(
      z.object({
        lessonId: Uuid,
        timesCompleted: z.number().int().min(0),
        bestAccuracy: z.number().min(0).max(1).nullable(),
        lastCompletedAt: IsoDateTime.nullable(),
      }),
    ),
    trees: z.array(
      z.object({
        species: z.string(),
        ordinal: z.number().int().positive(),
        gp: z.number().int().min(0),
        stage: z.number().int().min(0),
        startedAt: IsoDateTime,
        completedAt: IsoDateTime.nullable(),
      }),
    ),
    achievements: z.array(z.object({ key: z.string(), unlockedAt: IsoDateTime })),
  }),
  srsCards: z.array(
    z.object({
      id: Uuid,
      lemma: z.string().nullable(),
      direction: z.string(),
      state: z.string(),
      due: IsoDateTime.nullable(),
      reps: z.number().int().min(0),
      lapses: z.number().int().min(0),
      maturedAt: IsoDateTime.nullable(),
    }),
  ),
  wordJournal: z.array(
    z.object({
      lemma: z.string(),
      treeOrdinal: z.number().int().positive(),
      maturedAt: IsoDateTime,
    }),
  ),
  /** Not built in v0.1; always empty until the features that create them land. */
  notes: z.array(z.never()),
  certificates: z.array(z.never()),
});
export type ExportBundle = z.infer<typeof ExportBundle>;
