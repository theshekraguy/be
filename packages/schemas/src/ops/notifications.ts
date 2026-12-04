import { z } from 'zod';
import { TzOffsetMinutes, Uuid } from '../common/primitives.js';

/**
 * Push notifications — T-055a, `03 NT-1`–`NT-5`, `NT-11`, `05 §12`, `06 §12`, `24 §5` P117–P119.
 * Email is deferred in v0.1 (`20` NT-8), so preferences here are the PUSH column only.
 */

/**
 * `06 §12` `notification_preferences.category`, minus `billing` — transactional messages
 * are never suppressible (`03 NT-10`, `05 §12`), so there is nothing to toggle. The
 * engine's `NOTIFY_CATEGORIES` lists the same eight; a parity test keeps them together.
 */
export const NotificationCategory = z.enum([
  'practice',
  'streak',
  'reviews',
  'tree',
  'league',
  'social',
  'report',
  'product',
]);
export type NotificationCategory = z.infer<typeof NotificationCategory>;

/**
 * The token `expo-notifications` hands the app (`getExpoPushTokenAsync`). Expo's docs
 * show `ExponentPushToken[…]`; `ExpoPushToken[…]` is accepted too. Never logged.
 */
export const ExpoPushToken = z
  .string()
  .max(255)
  .regex(/^Expo(nent)?PushToken\[[^\]\s]+\]$/, 'expected an Expo push token');

/**
 * `PUT /v1/me/push-token`: this session's device may receive pushes at `token`. The
 * offset is the device's CURRENT one — the dispatcher uses it to find "20:30 local now".
 * `timezone` is the IANA name, kept for a later send-time model; optional.
 */
export const RegisterPushTokenRequest = z.object({
  token: ExpoPushToken,
  tzOffsetMinutes: TzOffsetMinutes,
  timezone: z.string().min(1).max(64).optional(),
});
export type RegisterPushTokenRequest = z.infer<typeof RegisterPushTokenRequest>;

const Hour = z.number().int().min(0).max(23);

/**
 * Whole local hours, `[startHour, endHour)`; `startHour > endHour` wraps midnight
 * (`{ startHour: 23, endHour: 7 }`). 00:00–06:00 is quiet for everyone whatever is set
 * here (`07 §10`).
 */
export const QuietHours = z
  .object({ startHour: Hour, endHour: Hour })
  .refine((q) => q.startHour !== q.endHour, { message: 'quiet hours must not be empty' });
export type QuietHours = z.infer<typeof QuietHours>;

/** `HH:MM`, local. */
export const ReminderTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM');

const Categories = z.object({
  practice: z.boolean(),
  streak: z.boolean(),
  reviews: z.boolean(),
  tree: z.boolean(),
  league: z.boolean(),
  social: z.boolean(),
  report: z.boolean(),
  product: z.boolean(),
});

/** `GET /v1/me/notifications` — `03 §14` "8 toggles + quiet hours" and the reminder time. */
export const NotificationSettings = z.object({
  /** Push on/off per category. Unset ones read as the default: all on except social. */
  categories: Categories,
  /** Null: none of the learner's own (00:00–06:00 still applies). */
  quietHours: QuietHours.nullable(),
  /** Null: "smart" — 19:00 local until a send-time model exists (`07 §10`). */
  reminderTime: ReminderTime.nullable(),
});
export type NotificationSettings = z.infer<typeof NotificationSettings>;

/** `PATCH /v1/me/notifications`: any subset, at least one field. Null clears a value. */
export const UpdateNotificationSettingsRequest = z
  .object({
    categories: Categories.partial()
      .refine((c) => Object.keys(c).length > 0, { message: 'at least one category' })
      .optional(),
    quietHours: QuietHours.nullable().optional(),
    reminderTime: ReminderTime.nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one setting' });
export type UpdateNotificationSettingsRequest = z.infer<typeof UpdateNotificationSettingsRequest>;

/** `06 §12` `notification_sends.template_key` for a push. */
export const PushTemplateKey = z.enum(['practice', 'streak_risk', 'reviews_due', 'tree_stage']);
export type PushTemplateKey = z.infer<typeof PushTemplateKey>;

/**
 * The `data` every push carries (`05 §12`) — the app's half (T-055b) reads it when a
 * notification is tapped: `url` is an Expo Router path to open, `analyticsId` is the
 * `notification_sends` row, sent back as `app.notification_opened`.
 */
export const PushData = z.object({
  url: z.string().startsWith('/'),
  analyticsId: Uuid,
  templateKey: PushTemplateKey,
});
export type PushData = z.infer<typeof PushData>;
