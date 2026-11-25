import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { DailyGoal, UpdateSettingsRequest, type UserSettings } from '@boro/schemas';
import { dailyGoalMinutes, dailyGoalXp } from '@boro/learning-engine';
import { learnerCopy } from '../../copy';
import {
  SAVE_ERROR_KEY,
  SETTING_ROWS,
  SETTINGS_QUERY_KEY,
  applyChange,
  beginSave,
  isUnchanged,
  patchFor,
  presentSettings,
  rollbackSettings,
  selectChoice,
  settleSave,
  type SettingsChange,
} from '../state';

const bnDigits = createTranslator('bn', true);
const bnLatin = createTranslator('bn', false);
const en = createTranslator('en', false);

const fixture = {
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

const changes = [
  { field: 'dailyGoal', value: 'intense' },
  { field: 'dataSaver', value: 'wifi_only' },
  { field: 'audioQuality', value: 'low' },
  { field: 'audioVariety', value: 'en-US' },
  { field: 'theme', value: 'dark' },
  { field: 'liteMode', value: 'off' },
  { field: 'soundEffects', value: false },
  { field: 'haptics', value: false },
  { field: 'numerals', value: 'bengali' },
  { field: 'locale', value: 'en' },
] satisfies readonly SettingsChange[];

describe('option lists', () => {
  it('lists every row in the brief order, with the XP target on each goal', () => {
    expect(SETTINGS_QUERY_KEY).toEqual(['me', 'settings']);
    const rows = presentSettings(fixture, bnDigits);
    expect(rows.map((row) => row.id)).toEqual([...SETTING_ROWS]);

    const goal = rows[0];
    expect(goal?.control.kind).toBe('choice');
    if (goal?.control.kind !== 'choice') return;
    expect(goal.control.options.map((option) => option.value)).toEqual([...DailyGoal.options]);
    expect(goal.control.options.map((option) => option.label)).toEqual(
      DailyGoal.options.map((option) =>
        learnerCopy(
          bnDigits,
          option === 'casual'
            ? 'settings.goal.casual'
            : option === 'regular'
              ? 'settings.goal.regular'
              : option === 'serious'
                ? 'settings.goal.serious'
                : 'settings.goal.intense',
          { minutes: dailyGoalMinutes(option), xp: dailyGoalXp(option) },
        ),
      ),
    );
    expect(goal.control.options.find((option) => option.value === 'regular')?.label).toContain(
      '৫০',
    );
    const latin = presentSettings(fixture, bnLatin);
    const latinGoal = latin[0];
    if (latinGoal?.control.kind === 'choice') {
      expect(
        latinGoal.control.options.find((option) => option.value === 'regular')?.label,
      ).toContain('50');
    }
    const english = presentSettings(fixture, en);
    expect(english[english.length - 1]?.title).toBe(learnerCopy(en, 'account.entry'));
    const englishGoal = english[0];
    if (englishGoal?.control.kind === 'choice') {
      expect(
        englishGoal.control.options.find((option) => option.value === 'casual')?.label,
      ).toContain('Casual');
    }
    expect(goal.control.options.find((option) => option.selected)?.value).toBe('regular');

    const account = rows[rows.length - 1];
    expect(account).toEqual({
      id: 'account',
      title: learnerCopy(bnDigits, 'account.entry'),
      control: { kind: 'link' },
    });
  });

  it('selects nothing for a daily goal that is none of the four', () => {
    const rows = presentSettings(
      { ...fixture, dailyGoal: null, haptics: false, theme: 'dark' },
      bnDigits,
    );
    const goal = rows.find((row) => row.id === 'dailyGoal');
    const theme = rows.find((row) => row.id === 'theme');
    const haptics = rows.find((row) => row.id === 'haptics');
    expect(goal?.control.kind).toBe('choice');
    if (goal?.control.kind === 'choice') {
      expect(goal.control.options.every((option) => !option.selected)).toBe(true);
    }
    expect(theme?.control).toMatchObject({
      kind: 'choice',
      options: expect.arrayContaining([
        { value: 'dark', selected: true, label: expect.any(String) },
      ]),
    });
    expect(haptics?.control).toEqual({ kind: 'switch', on: false });
  });

  it('turns a chip id into one change, and refuses a switch row or an unknown value', () => {
    expect(selectChoice('theme', 'light')).toEqual({ field: 'theme', value: 'light' });
    expect(selectChoice('dataSaver', 'wifi_only')).toEqual({
      field: 'dataSaver',
      value: 'wifi_only',
    });
    expect(selectChoice('audioVariety', 'en-US')).toEqual({
      field: 'audioVariety',
      value: 'en-US',
    });
    expect(selectChoice('locale', 'en')).toEqual({ field: 'locale', value: 'en' });
    expect(selectChoice('numerals', 'bengali')).toEqual({ field: 'numerals', value: 'bengali' });
    expect(selectChoice('liteMode', 'on')).toEqual({ field: 'liteMode', value: 'on' });
    expect(selectChoice('audioQuality', 'high')).toEqual({ field: 'audioQuality', value: 'high' });
    expect(selectChoice('dailyGoal', 'casual')).toEqual({ field: 'dailyGoal', value: 'casual' });
    expect(selectChoice('dailyGoal', 'nope')).toBeNull();
    expect(selectChoice('theme', 'sepia')).toBeNull();
    expect(selectChoice('soundEffects', 'true')).toBeNull();
    expect(selectChoice('haptics', 'false')).toBeNull();
    expect(selectChoice('account', 'account')).toBeNull();
  });
});

describe('one-field patch and rollback', () => {
  it('patches exactly the field that changed, and leaves the previous object alone', () => {
    for (const change of changes) {
      const patch = patchFor(change);
      expect(Object.keys(patch)).toEqual([change.field]);
      expect(UpdateSettingsRequest.safeParse(patch).success).toBe(true);
      const next = applyChange(fixture, change);
      expect(next).not.toBe(fixture);
      expect(next[change.field]).toBe(change.value);
      expect(fixture[change.field]).not.toBe(change.value);
      expect(isUnchanged(fixture, change)).toBe(false);
      expect(isUnchanged(next, change)).toBe(true);
    }
  });

  it('shows the change immediately, then restores the same snapshot when the save fails', () => {
    const change: SettingsChange = { field: 'theme', value: 'dark' };
    const save = beginSave(fixture, change);
    expect(save.previous).toBe(fixture);
    expect(save.shown.theme).toBe('dark');
    expect(save.patch).toEqual({ theme: 'dark' });
    expect(rollbackSettings(save.previous)).toBe(fixture);

    const failed = settleSave(save, { ok: false });
    expect(failed.settings).toBe(fixture);
    expect(failed.errorKey).toBe(SAVE_ERROR_KEY);
    expect(learnerCopy(bnDigits, SAVE_ERROR_KEY)).toBe(learnerCopy(bnDigits, 'error.generic'));

    const server = { ...fixture, theme: 'dark' as const, liteMode: 'on' as const };
    const ok = settleSave(save, { ok: true, settings: server });
    expect(ok.settings).toBe(server);
    expect(ok.errorKey).toBeNull();
  });
});
