import { describe, expect, it } from 'vitest';
import {
  ExpoPushToken,
  NotificationCategory,
  NotificationSettings,
  PushData,
  QuietHours,
  RegisterPushTokenRequest,
  ReminderTime,
  UpdateNotificationSettingsRequest,
} from '../ops/notifications.js';

/** T-055a's DTOs: push tokens, notification preferences, and a push's data. */

describe('ExpoPushToken', () => {
  it('accepts both documented spellings and nothing else', () => {
    expect(ExpoPushToken.safeParse('ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]').success).toBe(true);
    expect(ExpoPushToken.safeParse('ExpoPushToken[abc-123_X]').success).toBe(true);
    for (const bad of [
      '',
      'ExponentPushToken[]',
      'fcm:abc',
      'ExponentPushToken[a b]',
      'x'.repeat(300),
    ]) {
      expect(ExpoPushToken.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe('RegisterPushTokenRequest', () => {
  it('needs a token and a quarter-hour offset; the IANA zone is optional', () => {
    const token = 'ExponentPushToken[abc]';
    expect(RegisterPushTokenRequest.safeParse({ token, tzOffsetMinutes: 360 }).success).toBe(true);
    expect(
      RegisterPushTokenRequest.safeParse({
        token,
        tzOffsetMinutes: 345,
        timezone: 'Asia/Kathmandu',
      }).success,
    ).toBe(true);
    expect(RegisterPushTokenRequest.safeParse({ token, tzOffsetMinutes: 361 }).success).toBe(false);
    expect(RegisterPushTokenRequest.safeParse({ token }).success).toBe(false);
  });
});

describe('notification settings', () => {
  it('has the eight toggleable categories, and billing is not one', () => {
    expect(NotificationCategory.options).toHaveLength(8);
    expect(NotificationCategory.safeParse('billing').success).toBe(false);
  });

  it('accepts wrapping quiet hours and refuses an empty window', () => {
    expect(QuietHours.safeParse({ startHour: 23, endHour: 7 }).success).toBe(true);
    expect(QuietHours.safeParse({ startHour: 7, endHour: 7 }).success).toBe(false);
    expect(QuietHours.safeParse({ startHour: 24, endHour: 7 }).success).toBe(false);
  });

  it('takes a reminder time as HH:MM', () => {
    expect(ReminderTime.safeParse('07:30').success).toBe(true);
    expect(ReminderTime.safeParse('23:59').success).toBe(true);
    for (const bad of ['7:30', '24:00', '12:60', '12:00:00']) {
      expect(ReminderTime.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('parses a full settings body', () => {
    const all = Object.fromEntries(NotificationCategory.options.map((c) => [c, true]));
    expect(
      NotificationSettings.safeParse({ categories: all, quietHours: null, reminderTime: null })
        .success,
    ).toBe(true);
  });

  it('patches any subset, at least one field, and nothing unknown', () => {
    const P = UpdateNotificationSettingsRequest;
    expect(P.safeParse({ categories: { social: true } }).success).toBe(true);
    expect(P.safeParse({ quietHours: null }).success).toBe(true);
    expect(P.safeParse({ reminderTime: '08:00' }).success).toBe(true);
    expect(P.safeParse({}).success).toBe(false);
    expect(P.safeParse({ categories: {} }).success).toBe(false);
    expect(P.safeParse({ categories: { billing: false } }).success).toBe(false);
    expect(P.safeParse({ fewer: true }).success).toBe(false);
  });
});

describe('PushData', () => {
  it('carries an app path, the send id and the template', () => {
    const ok = {
      url: '/review',
      analyticsId: '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
      templateKey: 'reviews_due',
    };
    expect(PushData.safeParse(ok).success).toBe(true);
    expect(PushData.safeParse({ ...ok, url: 'https://evil.example' }).success).toBe(false);
    expect(PushData.safeParse({ ...ok, templateKey: 'billing' }).success).toBe(false);
  });
});
