/**
 * The settings screen's save, without React. The route uses the same
 * `beginSave` / `settleSave` pair around its query cache. This runs them
 * against a client so the tap can be tested in Node.
 */
import type { UpdateSettingsRequest, UserSettings } from '@boro/schemas';
import type { BnKey } from '@boro/i18n';
import { beginSave, settleSave, type SettingsChange } from './state';

export interface SettingsPatchClient {
  patchSettings(body: UpdateSettingsRequest): Promise<UserSettings>;
}

export interface SettingsTapOutcome {
  readonly sent: UpdateSettingsRequest;
  readonly shownWhileSaving: UserSettings;
  readonly shownAfter: UserSettings;
  readonly errorKey: BnKey | null;
}

/**
 * Optimistic value first, then one PATCH. The server's object replaces it.
 * A rejection rolls back to the snapshot and names the generic error.
 */
export async function runSettingsTap(
  client: SettingsPatchClient,
  current: UserSettings,
  change: SettingsChange,
): Promise<SettingsTapOutcome> {
  const save = beginSave(current, change);
  try {
    const settings = await client.patchSettings(save.patch);
    const settled = settleSave(save, { ok: true, settings });
    return {
      sent: save.patch,
      shownWhileSaving: save.shown,
      shownAfter: settled.settings,
      errorKey: settled.errorKey,
    };
  } catch {
    const settled = settleSave(save, { ok: false });
    return {
      sent: save.patch,
      shownWhileSaving: save.shown,
      shownAfter: settled.settings,
      errorKey: settled.errorKey,
    };
  }
}
