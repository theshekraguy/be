/**
 * What the settings screen decides. Pure: the screen renders and calls the API.
 *
 * Each change is one field of `PATCH /v1/me/settings`. The optimistic value is
 * `applyChange`; a failure puts the previous object back (`rollbackSettings`).
 *
 * TODO(spec): a failed PATCH is not written to the outbox (I2). The brief leaves
 * offline replay out of this task, so a change made with the radio off is lost
 * after the rollback rather than retried later.
 */
import type { DailyGoal, UpdateSettingsRequest, UserSettings } from '@boro/schemas';
import type { BnKey, Translator } from '@boro/i18n';
import { dailyGoalMinutes, dailyGoalXp } from '@boro/learning-engine';
import { learnerCopy } from '../copy';

/** Shared with the root layout, so a save updates the running theme. */
export const SETTINGS_QUERY_KEY = ['me', 'settings'] as const;

/** The generic line a failed save shows. The load error uses `reviewErrorKey`. */
export const SAVE_ERROR_KEY = 'error.generic' satisfies BnKey;

export type SettingRowId =
  | 'dailyGoal'
  | 'dataSaver'
  | 'audioQuality'
  | 'audioVariety'
  | 'theme'
  | 'liteMode'
  | 'soundEffects'
  | 'haptics'
  | 'numerals'
  | 'locale'
  | 'account';

/**
 * Screen order (`03 §14`, T-057a). Account is the link row, not a setting.
 * Grouped into Cards with section headers on the detail screen (`04 §6.7`).
 */
export const SETTING_SECTIONS = [
  { id: 'learning', titleKey: 'settings.section.learning', rows: ['dailyGoal'] },
  {
    id: 'data',
    titleKey: 'settings.section.data',
    rows: ['dataSaver', 'audioQuality', 'audioVariety'],
  },
  { id: 'display', titleKey: 'settings.section.display', rows: ['theme', 'liteMode'] },
  {
    id: 'feedback',
    titleKey: 'settings.section.feedback',
    rows: ['soundEffects', 'haptics'],
  },
  {
    id: 'language',
    titleKey: 'settings.section.language',
    rows: ['numerals', 'locale'],
  },
  { id: 'account', titleKey: 'settings.section.account', rows: ['account'] },
] as const satisfies ReadonlyArray<{
  readonly id: string;
  readonly titleKey: BnKey;
  readonly rows: readonly SettingRowId[];
}>;

export const SETTING_ROWS = SETTING_SECTIONS.flatMap((section) => [...section.rows]);

export type SettingsChange =
  | { readonly field: 'dailyGoal'; readonly value: DailyGoal }
  | { readonly field: 'dataSaver'; readonly value: UserSettings['dataSaver'] }
  | { readonly field: 'audioQuality'; readonly value: UserSettings['audioQuality'] }
  | { readonly field: 'audioVariety'; readonly value: UserSettings['audioVariety'] }
  | { readonly field: 'theme'; readonly value: UserSettings['theme'] }
  | { readonly field: 'liteMode'; readonly value: UserSettings['liteMode'] }
  | { readonly field: 'soundEffects'; readonly value: boolean }
  | { readonly field: 'haptics'; readonly value: boolean }
  | { readonly field: 'numerals'; readonly value: UserSettings['numerals'] }
  | { readonly field: 'locale'; readonly value: UserSettings['locale'] };

const ROW_TITLE = {
  dailyGoal: 'settings.dailyGoal',
  dataSaver: 'settings.dataSaver',
  audioQuality: 'settings.audioQuality',
  audioVariety: 'settings.audioVariety',
  theme: 'settings.theme',
  liteMode: 'settings.liteMode',
  soundEffects: 'settings.soundEffects',
  haptics: 'settings.haptics',
  numerals: 'settings.numerals',
  locale: 'settings.language',
  account: 'account.entry',
} as const satisfies Record<SettingRowId, BnKey>;

const GOAL_KEYS = {
  casual: 'settings.goal.casual',
  regular: 'settings.goal.regular',
  serious: 'settings.goal.serious',
  intense: 'settings.goal.intense',
} as const satisfies Record<DailyGoal, BnKey>;

const DATA_SAVER_KEYS = {
  off: 'settings.dataSaver.off',
  on: 'settings.dataSaver.on',
  wifi_only: 'settings.dataSaver.wifiOnly',
} as const satisfies Record<UserSettings['dataSaver'], BnKey>;

const AUDIO_QUALITY_KEYS = {
  low: 'settings.audioQuality.low',
  standard: 'settings.audioQuality.standard',
  high: 'settings.audioQuality.high',
} as const satisfies Record<UserSettings['audioQuality'], BnKey>;

const AUDIO_VARIETY_KEYS = {
  'en-GB': 'settings.audioVariety.enGB',
  'en-US': 'settings.audioVariety.enUS',
} as const satisfies Record<UserSettings['audioVariety'], BnKey>;

const THEME_KEYS = {
  system: 'settings.theme.system',
  light: 'settings.theme.light',
  dark: 'settings.theme.dark',
} as const satisfies Record<UserSettings['theme'], BnKey>;

const LITE_KEYS = {
  auto: 'settings.liteMode.auto',
  on: 'settings.liteMode.on',
  off: 'settings.liteMode.off',
} as const satisfies Record<UserSettings['liteMode'], BnKey>;

const NUMERAL_KEYS = {
  bengali: 'settings.numerals.bengali',
  latin: 'settings.numerals.latin',
} as const satisfies Record<UserSettings['numerals'], BnKey>;

const LOCALE_KEYS = {
  bn: 'settings.language.bn',
  en: 'settings.language.en',
} as const satisfies Record<UserSettings['locale'], BnKey>;

export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
  readonly selected: boolean;
}

export type SettingsRowView =
  | {
      readonly id:
        | 'dailyGoal'
        | 'dataSaver'
        | 'audioQuality'
        | 'audioVariety'
        | 'theme'
        | 'liteMode'
        | 'numerals'
        | 'locale';
      readonly title: string;
      readonly control: { readonly kind: 'choice'; readonly options: readonly ChoiceOption[] };
    }
  | {
      readonly id: 'soundEffects' | 'haptics';
      readonly title: string;
      readonly control: { readonly kind: 'switch'; readonly on: boolean };
    }
  | {
      readonly id: 'account';
      readonly title: string;
      readonly control: { readonly kind: 'link' };
    };

interface Labelled<T extends string> {
  readonly value: T;
  readonly label: string;
}

/**
 * `Object.keys` is `string[]`. The record is an object literal whose keys are
 * exactly `T`, in the order the row should show them.
 */
function orderedLabels<T extends string>(
  copy: Translator,
  keys: Record<T, BnKey>,
  values?: (value: T) => Readonly<Record<string, string | number>>,
): readonly Labelled<T>[] {
  return (Object.keys(keys) as T[]).map((value) => ({
    value,
    label: learnerCopy(copy, keys[value], values?.(value) ?? {}),
  }));
}

function withSelected(
  options: readonly Labelled<string>[],
  selected: string | null,
): readonly ChoiceOption[] {
  return options.map((option) => ({
    value: option.value,
    label: option.label,
    selected: option.value === selected,
  }));
}

function isListed<T extends string>(value: string, keys: Record<T, BnKey>): value is T {
  return (Object.keys(keys) as readonly string[]).includes(value);
}

/** One field, or null when `value` is not one of that row's options. */
export function selectChoice(row: SettingRowId, value: string): SettingsChange | null {
  switch (row) {
    case 'dailyGoal':
      return isListed(value, GOAL_KEYS) ? { field: 'dailyGoal', value } : null;
    case 'dataSaver':
      return isListed(value, DATA_SAVER_KEYS) ? { field: 'dataSaver', value } : null;
    case 'audioQuality':
      return isListed(value, AUDIO_QUALITY_KEYS) ? { field: 'audioQuality', value } : null;
    case 'audioVariety':
      return isListed(value, AUDIO_VARIETY_KEYS) ? { field: 'audioVariety', value } : null;
    case 'theme':
      return isListed(value, THEME_KEYS) ? { field: 'theme', value } : null;
    case 'liteMode':
      return isListed(value, LITE_KEYS) ? { field: 'liteMode', value } : null;
    case 'numerals':
      return isListed(value, NUMERAL_KEYS) ? { field: 'numerals', value } : null;
    case 'locale':
      return isListed(value, LOCALE_KEYS) ? { field: 'locale', value } : null;
    case 'soundEffects':
    case 'haptics':
    case 'account':
      return null;
  }
}

/** The body for `PATCH /v1/me/settings`: exactly the field that changed. */
export function patchFor(change: SettingsChange): UpdateSettingsRequest {
  switch (change.field) {
    case 'dailyGoal':
      return { dailyGoal: change.value };
    case 'dataSaver':
      return { dataSaver: change.value };
    case 'audioQuality':
      return { audioQuality: change.value };
    case 'audioVariety':
      return { audioVariety: change.value };
    case 'theme':
      return { theme: change.value };
    case 'liteMode':
      return { liteMode: change.value };
    case 'soundEffects':
      return { soundEffects: change.value };
    case 'haptics':
      return { haptics: change.value };
    case 'numerals':
      return { numerals: change.value };
    case 'locale':
      return { locale: change.value };
  }
}

/** The settings object after this one change. Does not mutate `current`. */
export function applyChange(current: UserSettings, change: SettingsChange): UserSettings {
  switch (change.field) {
    case 'dailyGoal':
      return { ...current, dailyGoal: change.value };
    case 'dataSaver':
      return { ...current, dataSaver: change.value };
    case 'audioQuality':
      return { ...current, audioQuality: change.value };
    case 'audioVariety':
      return { ...current, audioVariety: change.value };
    case 'theme':
      return { ...current, theme: change.value };
    case 'liteMode':
      return { ...current, liteMode: change.value };
    case 'soundEffects':
      return { ...current, soundEffects: change.value };
    case 'haptics':
      return { ...current, haptics: change.value };
    case 'numerals':
      return { ...current, numerals: change.value };
    case 'locale':
      return { ...current, locale: change.value };
  }
}

/** True when the tap would write the value already stored. The screen skips it. */
export function isUnchanged(current: UserSettings, change: SettingsChange): boolean {
  return current[change.field] === change.value;
}

export interface SettingsSave {
  readonly previous: UserSettings;
  readonly shown: UserSettings;
  readonly patch: UpdateSettingsRequest;
}

/** What the screen shows the moment a row is tapped, before the server answers. */
export function beginSave(current: UserSettings, change: SettingsChange): SettingsSave {
  return {
    previous: current,
    shown: applyChange(current, change),
    patch: patchFor(change),
  };
}

/**
 * The snapshot from before the tap. Same object the cache held, so a rollback
 * cannot drift from a rebuilt copy.
 */
export function rollbackSettings(previous: UserSettings): UserSettings {
  return previous;
}

export interface SettledSave {
  readonly settings: UserSettings;
  readonly errorKey: BnKey | null;
}

/** Server wins. A rejection restores the snapshot and names the generic error. */
export function settleSave(
  save: SettingsSave,
  result: { readonly ok: true; readonly settings: UserSettings } | { readonly ok: false },
): SettledSave {
  if (result.ok) return { settings: result.settings, errorKey: null };
  return { settings: rollbackSettings(save.previous), errorKey: SAVE_ERROR_KEY };
}

export interface SettingsSectionView {
  readonly id: string;
  readonly title: string;
  readonly rows: readonly SettingsRowView[];
}

/** Every section, with its rows, for the grouped Cards layout (`04 §6.7`). */
export function presentSettingSections(
  settings: UserSettings,
  copy: Translator,
): readonly SettingsSectionView[] {
  return SETTING_SECTIONS.map((section) => ({
    id: section.id,
    title: learnerCopy(copy, section.titleKey),
    rows: section.rows.map((id) => rowView(id, settings, copy)),
  }));
}

/** Every row, in order, with the option that `GET` currently has selected. */
export function presentSettings(
  settings: UserSettings,
  copy: Translator,
): readonly SettingsRowView[] {
  return presentSettingSections(settings, copy).flatMap((section) => [...section.rows]);
}

function rowView(id: SettingRowId, settings: UserSettings, copy: Translator): SettingsRowView {
  const title = learnerCopy(copy, ROW_TITLE[id]);
  switch (id) {
    case 'dailyGoal':
      return {
        id,
        title,
        control: {
          kind: 'choice',
          options: withSelected(
            orderedLabels(copy, GOAL_KEYS, (goal) => ({
              minutes: dailyGoalMinutes(goal),
              xp: dailyGoalXp(goal),
            })),
            settings.dailyGoal,
          ),
        },
      };
    case 'dataSaver':
      return {
        id,
        title,
        control: {
          kind: 'choice',
          options: withSelected(orderedLabels(copy, DATA_SAVER_KEYS), settings.dataSaver),
        },
      };
    case 'audioQuality':
      return {
        id,
        title,
        control: {
          kind: 'choice',
          options: withSelected(orderedLabels(copy, AUDIO_QUALITY_KEYS), settings.audioQuality),
        },
      };
    case 'audioVariety':
      return {
        id,
        title,
        control: {
          kind: 'choice',
          options: withSelected(orderedLabels(copy, AUDIO_VARIETY_KEYS), settings.audioVariety),
        },
      };
    case 'theme':
      return {
        id,
        title,
        control: {
          kind: 'choice',
          options: withSelected(orderedLabels(copy, THEME_KEYS), settings.theme),
        },
      };
    case 'liteMode':
      return {
        id,
        title,
        control: {
          kind: 'choice',
          options: withSelected(orderedLabels(copy, LITE_KEYS), settings.liteMode),
        },
      };
    case 'numerals':
      return {
        id,
        title,
        control: {
          kind: 'choice',
          options: withSelected(orderedLabels(copy, NUMERAL_KEYS), settings.numerals),
        },
      };
    case 'locale':
      return {
        id,
        title,
        control: {
          kind: 'choice',
          options: withSelected(orderedLabels(copy, LOCALE_KEYS), settings.locale),
        },
      };
    case 'soundEffects':
      return { id, title, control: { kind: 'switch', on: settings.soundEffects } };
    case 'haptics':
      return { id, title, control: { kind: 'switch', on: settings.haptics } };
    case 'account':
      return { id, title, control: { kind: 'link' } };
  }
}
