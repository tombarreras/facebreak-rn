// The user's settings (007 data-model.md § SettingKey, contracts/settings-core.md § API): seven
// settings with their stable stored keys, defaults and allowed values. Labels are never stored, so a
// language change keeps every value (FR-004). Colours are Android's Color constants, which native used
// (research §3); font sizes are FR-013's multipliers.

export type ColorKey = 'red' | 'green' | 'blue' | 'yellow' | 'black' | 'white' | 'darkGray' | 'lightGray' | 'cyan' | 'magenta' | 'transparent';
export type FontSizeKey = 'veryLarge' | 'large' | 'medium' | 'small' | 'verySmall';
export type PerformanceModeKey = 'fast' | 'accurate';
export type SettingName = 'boxLineWidth' | 'boxColor' | 'fontColor' | 'fontSize' | 'performanceMode' | 'analysisTime' | 'inAppReview';
export type NumberSettingName = 'boxLineWidth' | 'analysisTime';
export type ChoiceSettingName = 'boxColor' | 'fontColor' | 'fontSize' | 'performanceMode';

/** FR-011: the native order. */
export const COLOR_KEYS: readonly ColorKey[] = ['red', 'green', 'blue', 'yellow', 'black', 'white', 'darkGray', 'lightGray', 'cyan', 'magenta', 'transparent'];

export const COLOR_HEX: Readonly<Record<ColorKey, string>> = {
  red: '#FF0000',
  green: '#00FF00',
  blue: '#0000FF',
  yellow: '#FFFF00',
  black: '#000000',
  white: '#FFFFFF',
  darkGray: '#444444',
  lightGray: '#CCCCCC',
  cyan: '#00FFFF',
  magenta: '#FF00FF',
  transparent: '#00000000',
};

/** FR-013: very large → very small, the native order. */
export const FONT_SIZE_KEYS: readonly FontSizeKey[] = ['veryLarge', 'large', 'medium', 'small', 'verySmall'];

export const FONT_SCALE: Readonly<Record<FontSizeKey, number>> = { veryLarge: 1.5, large: 1.25, medium: 1.0, small: 0.75, verySmall: 0.5 };

export const PERFORMANCE_MODE_KEYS: readonly PerformanceModeKey[] = ['fast', 'accurate'];

export interface SettingsValues {
  readonly boxLineWidth: number;
  readonly boxColor: ColorKey;
  readonly fontColor: ColorKey;
  readonly fontSize: FontSizeKey;
  readonly performanceMode: PerformanceModeKey;
  readonly analysisTime: number;
  readonly inAppReview: boolean;
}

export type SettingDefinition =
  | { readonly key: string; readonly kind: 'number'; readonly default: number; readonly min: number; readonly max: number; readonly decimals: 0 | 1 }
  | { readonly key: string; readonly kind: 'choice'; readonly default: string; readonly options: readonly string[] }
  | { readonly key: string; readonly kind: 'switch'; readonly default: boolean };

export const SETTINGS_STORAGE_KEYS: Readonly<Record<SettingName, string>> = {
  boxLineWidth: 'settings.boxLineWidth',
  boxColor: 'settings.boxColor',
  fontColor: 'settings.fontColor',
  fontSize: 'settings.fontSize',
  performanceMode: 'settings.performanceMode',
  analysisTime: 'settings.analysisTime',
  inAppReview: 'settings.inAppReview',
};

/** The seven settings in Settings order (contracts/settings-ui.md § Layout). */
export const SETTING_DEFINITIONS = {
  boxLineWidth: { key: SETTINGS_STORAGE_KEYS.boxLineWidth, kind: 'number', default: 5, min: 1, max: 20, decimals: 1 },
  boxColor: { key: SETTINGS_STORAGE_KEYS.boxColor, kind: 'choice', default: 'green', options: COLOR_KEYS },
  fontColor: { key: SETTINGS_STORAGE_KEYS.fontColor, kind: 'choice', default: 'white', options: COLOR_KEYS },
  fontSize: { key: SETTINGS_STORAGE_KEYS.fontSize, kind: 'choice', default: 'medium', options: FONT_SIZE_KEYS },
  performanceMode: { key: SETTINGS_STORAGE_KEYS.performanceMode, kind: 'choice', default: 'fast', options: PERFORMANCE_MODE_KEYS },
  analysisTime: { key: SETTINGS_STORAGE_KEYS.analysisTime, kind: 'number', default: 5, min: 1, max: 30, decimals: 0 },
  inAppReview: { key: SETTINGS_STORAGE_KEYS.inAppReview, kind: 'switch', default: true },
} as const satisfies Readonly<Record<SettingName, SettingDefinition>>;

export const SETTING_NAMES: readonly SettingName[] = ['boxLineWidth', 'boxColor', 'fontColor', 'fontSize', 'performanceMode', 'analysisTime', 'inAppReview'];

/** Spec US1 AC1. */
export const DEFAULT_SETTINGS: SettingsValues = {
  boxLineWidth: 5,
  boxColor: 'green',
  fontColor: 'white',
  fontSize: 'medium',
  performanceMode: 'fast',
  analysisTime: 5,
  inAppReview: true,
};
