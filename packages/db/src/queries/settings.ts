import { eq, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { userProfiles, userSettings, users } from '../schema/identity.js';

/**
 * A learner's synced settings (`03 §14`, AQ26) — spread over three tables: the UI locale
 * on `users`, the daily XP target on `user_profiles`, the rest on `user_settings`.
 */
export interface SettingsRow {
  readonly uiLocale: string;
  readonly audioVariety: string;
  readonly numerals: string;
  readonly dataSaver: string;
  readonly audioQuality: string;
  readonly liteMode: string;
  readonly theme: string;
  readonly soundEffects: boolean;
  readonly haptics: boolean;
  readonly dailyGoalXp: number;
}

/** The `user_settings` columns `PATCH /v1/me/settings` may write. */
export type SettingsColumns = Partial<
  Pick<
    SettingsRow,
    | 'audioVariety'
    | 'numerals'
    | 'dataSaver'
    | 'audioQuality'
    | 'liteMode'
    | 'theme'
    | 'soundEffects'
    | 'haptics'
  >
>;

export interface SettingsPatch {
  readonly uiLocale?: string;
  readonly dailyGoalXp?: number;
  readonly settings: SettingsColumns;
}

export async function getSettings(db: Database, userId: string): Promise<SettingsRow | null> {
  const rows = await db
    .select({
      uiLocale: users.uiLocale,
      audioVariety: userSettings.audioVariety,
      numerals: userSettings.numerals,
      dataSaver: userSettings.dataSaver,
      audioQuality: userSettings.audioQuality,
      liteMode: userSettings.liteMode,
      theme: userSettings.theme,
      soundEffects: userSettings.soundEffects,
      haptics: userSettings.haptics,
      dailyGoalXp: userProfiles.dailyGoalXp,
    })
    .from(users)
    .innerJoin(userSettings, eq(userSettings.userId, users.id))
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Applies a partial update in one transaction: a field left out keeps its value. Nothing
 * is awarded, so a replay writes the same values (last write wins) and needs no key.
 */
export async function updateSettings(
  db: Database,
  userId: string,
  patch: SettingsPatch,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (patch.uiLocale !== undefined) {
      await tx.update(users).set({ uiLocale: patch.uiLocale }).where(eq(users.id, userId));
    }
    if (patch.dailyGoalXp !== undefined) {
      await tx
        .update(userProfiles)
        .set({ dailyGoalXp: patch.dailyGoalXp })
        .where(eq(userProfiles.userId, userId));
    }
    if (Object.keys(patch.settings).length > 0) {
      await tx
        .update(userSettings)
        .set({ ...patch.settings, updatedAt: sql`now()` })
        .where(eq(userSettings.userId, userId));
    }
  });
}
