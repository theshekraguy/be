import { describe, expect, it, vi } from 'vitest';
import { createTranslator } from '@boro/i18n';
import type { UpdateSettingsRequest, UserSettings } from '@boro/schemas';
import { learnerCopy } from '../../copy';
import { presentSettings, SAVE_ERROR_KEY, SETTING_ROWS } from '../state';
import { runSettingsTap, type SettingsPatchClient } from '../screen';

const loaded = {
  locale: 'bn',
  audioVariety: 'en-GB',
  numerals: 'latin',
  dataSaver: 'on',
  audioQuality: 'standard',
  liteMode: 'auto',
  theme: 'system',
  soundEffects: true,
  haptics: true,
  dailyGoal: 'regular',
} satisfies UserSettings;

function client(
  patch: (body: UpdateSettingsRequest) => Promise<UserSettings>,
): SettingsPatchClient & {
  getSettings: () => Promise<UserSettings>;
  patchSettings: SettingsPatchClient['patchSettings'];
} {
  return {
    getSettings: vi.fn(async () => loaded),
    patchSettings: vi.fn(patch),
  };
}

describe('settings screen', () => {
  it('renders every row from GET, and a failed tap rolls the one-field patch back', async () => {
    const api = client(async () => {
      throw new Error('offline');
    });
    const fromGet = await api.getSettings();
    const rows = presentSettings(fromGet, createTranslator('bn', true));
    expect(rows.map((row) => row.id)).toEqual([...SETTING_ROWS]);
    expect(rows.find((row) => row.id === 'theme')?.control).toMatchObject({
      kind: 'choice',
      options: expect.arrayContaining([
        expect.objectContaining({ value: 'system', selected: true }),
      ]),
    });

    const outcome = await runSettingsTap(api, fromGet, { field: 'audioQuality', value: 'low' });
    expect(api.patchSettings).toHaveBeenCalledTimes(1);
    expect(api.patchSettings).toHaveBeenCalledWith({ audioQuality: 'low' });
    expect(outcome.sent).toEqual({ audioQuality: 'low' });
    expect(Object.keys(outcome.sent)).toEqual(['audioQuality']);
    expect(outcome.shownWhileSaving.audioQuality).toBe('low');
    expect(outcome.shownWhileSaving.theme).toBe(loaded.theme);
    expect(outcome.shownAfter).toBe(loaded);
    expect(outcome.errorKey).toBe(SAVE_ERROR_KEY);
    const copy = createTranslator('bn', true);
    expect(learnerCopy(copy, outcome.errorKey ?? SAVE_ERROR_KEY)).toBe(
      learnerCopy(copy, 'error.generic'),
    );
  });

  it('keeps the server settings after a one-field patch succeeds', async () => {
    const server = { ...loaded, theme: 'light' as const };
    const api = client(async () => server);
    const fromGet = await api.getSettings();
    const outcome = await runSettingsTap(api, fromGet, { field: 'theme', value: 'light' });
    expect(outcome.sent).toEqual({ theme: 'light' });
    expect(outcome.shownWhileSaving.theme).toBe('light');
    expect(outcome.shownAfter).toBe(server);
    expect(outcome.errorKey).toBeNull();
  });
});
