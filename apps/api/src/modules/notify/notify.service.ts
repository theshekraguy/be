import {
  clearDevicePushToken,
  findSessionDevice,
  getNotificationSettings,
  setDevicePushToken,
  updateNotificationSettings,
  type Database,
} from '@boro/db';
import { pushPrefsWithDefaults, type Clock } from '@boro/learning-engine';
import {
  NotificationSettings,
  type RegisterPushTokenRequest,
  type UpdateNotificationSettingsRequest,
} from '@boro/schemas';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import { parseOwnResponse } from '../learn/learn.service.js';

/**
 * Push tokens and notification preferences — ring 2. T-055a, `03 NT-11`, `05 §12`.
 *
 * Nothing here is awarded, so none of it takes an `Idempotency-Key`: a replayed PUT or
 * PATCH writes the same values (last write wins), as `PATCH /v1/me/settings` does.
 * Online only — no outbox entry: a preference that has not reached the server cannot
 * suppress a push the server sends, so the app (T-055b) must not pretend it saved one.
 */
export class NotifyService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  /** `GET /v1/me/notifications`. */
  async settings(learner: AuthenticatedLearner): Promise<NotificationSettings> {
    const row = await getNotificationSettings(this.db, learner.userId);
    // Every account is created with its settings row in one transaction (`createAccount`).
    if (row === null) throw new AppError('INTERNAL', { detail: 'user has no settings row' });
    return parseOwnResponse(NotificationSettings, {
      categories: pushPrefsWithDefaults(row.prefs),
      quietHours: row.quietHours,
      reminderTime: row.reminderTime,
    });
  }

  /** `PATCH /v1/me/notifications`: any subset. */
  async update(
    learner: AuthenticatedLearner,
    req: UpdateNotificationSettingsRequest,
  ): Promise<NotificationSettings> {
    await updateNotificationSettings(this.db, learner.userId, {
      ...(req.categories !== undefined ? { prefs: req.categories } : {}),
      ...(req.quietHours !== undefined ? { quietHours: req.quietHours } : {}),
      ...(req.reminderTime !== undefined ? { reminderTime: req.reminderTime } : {}),
    });
    return this.settings(learner);
  }

  /** `PUT /v1/me/push-token`: the device this session signed in on. */
  async registerToken(learner: AuthenticatedLearner, req: RegisterPushTokenRequest): Promise<void> {
    await setDevicePushToken(this.db, {
      deviceId: await this.deviceOf(learner),
      token: req.token,
      tzOffsetMinutes: req.tzOffsetMinutes,
      timezone: req.timezone ?? null,
      seenAt: new Date(this.clock.now()).toISOString(),
    });
  }

  /** `DELETE /v1/me/push-token`: this device stops receiving pushes (sign-out, permission off). */
  async clearToken(learner: AuthenticatedLearner): Promise<void> {
    await clearDevicePushToken(this.db, await this.deviceOf(learner));
  }

  private async deviceOf(learner: AuthenticatedLearner): Promise<string> {
    const id = await findSessionDevice(this.db, learner.userId, learner.sessionId);
    // A session is issued with its device (`upsertDevice`); none means the device row
    // was deleted under it. There is nothing to attach a token to.
    if (id === null) throw new NotFoundError('NOT_FOUND', { detail: 'no device for this session' });
    return id;
  }
}
