// Stored strings ↔ setting values ↔ what the overlay, detector and averaging consume (FR-004 to
// FR-007; data-model.md § SettingsValues "Load" and § SettingKey "Consumed as").
import type { LiveSettings } from '../live/settings.ts';
import type { SettingName, SettingsValues } from './definitions.ts';
import { COLOR_HEX, COLOR_KEYS, DEFAULT_SETTINGS, FONT_SCALE, FONT_SIZE_KEYS, SETTING_DEFINITIONS, SETTING_NAMES } from './definitions.ts';
import { parseNumberSetting } from './parse.ts';

/** One stored value, or null when it is not valid for the setting. */
export function parseStoredSetting<K extends SettingName>(name: K, stored: string | undefined): SettingsValues[K] | null {
  if (typeof stored !== 'string') return null;
  const definition = SETTING_DEFINITIONS[name];
  switch (definition.kind) {
    case 'number': {
      const parsed = parseNumberSetting(name as 'boxLineWidth' | 'analysisTime', stored, '.');
      return parsed.ok ? (parsed.value as SettingsValues[K]) : null;
    }
    case 'choice':
      return (definition.options as readonly string[]).includes(stored) ? (stored as SettingsValues[K]) : null;
    case 'switch':
      if (stored === 'on') return true as SettingsValues[K];
      if (stored === 'off') return false as SettingsValues[K];
      return null;
  }
}

/** FR-006: each key alone; a missing or invalid value gives that key's default. Unknown keys are ignored. */
export function loadSettings(snapshot: Readonly<Record<string, string>>): SettingsValues {
  const values: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const name of SETTING_NAMES) {
    let stored: string | undefined;
    try {
      stored = Object.prototype.hasOwnProperty.call(snapshot, SETTING_DEFINITIONS[name].key) ? snapshot[SETTING_DEFINITIONS[name].key] : undefined;
    } catch {
      stored = undefined;
    }
    const parsed = parseStoredSetting(name, stored);
    if (parsed !== null) values[name] = parsed;
  }
  return values as unknown as SettingsValues;
}

/** Whether a value is allowed for the setting (a value that bypassed parsing may not be). */
export function isValidSetting<K extends SettingName>(name: K, value: SettingsValues[K]): boolean {
  const definition = SETTING_DEFINITIONS[name];
  switch (definition.kind) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < definition.min || value > definition.max) return false;
      const scaled = value * 10 ** definition.decimals;
      return Math.abs(scaled - Math.round(scaled)) < 1e-9;
    }
    case 'choice':
      return typeof value === 'string' && (definition.options as readonly string[]).includes(value);
    case 'switch':
      return typeof value === 'boolean';
  }
}

/** The canonical stored form: "7.5", "12", "on"/"off", the option key (never a label). */
export function serializeSetting<K extends SettingName>(name: K, value: SettingsValues[K]): string {
  const definition = SETTING_DEFINITIONS[name];
  if (definition.kind === 'switch') return value ? 'on' : 'off';
  if (definition.kind === 'number') return String(Number((value as number).toFixed(definition.decimals)));
  return String(value);
}

/**
 * 007 A-24: the overlay style as stable keys, for test diagnostics (`overlay-style`):
 * `color=red width=10 text=yellow size=veryLarge`. Unknown values are shown as given.
 */
export function describeOverlayStyle(live: Pick<LiveSettings, 'boxColor' | 'boxWidthPt' | 'textColor' | 'fontScale'>): string {
  const colorKey = (hex: string) => COLOR_KEYS.find((key) => COLOR_HEX[key] === hex.toUpperCase()) ?? hex;
  const sizeKey = FONT_SIZE_KEYS.find((key) => FONT_SCALE[key] === live.fontScale) ?? String(live.fontScale);
  return `color=${colorKey(live.boxColor)} width=${String(live.boxWidthPt)} text=${colorKey(live.textColor)} size=${sizeKey}`;
}

/** FR-007: what the overlay, detector and averaging consume. */
export function toLiveSettings(values: SettingsValues): LiveSettings {
  return {
    boxColor: COLOR_HEX[values.boxColor],
    boxWidthPt: values.boxLineWidth,
    textColor: COLOR_HEX[values.fontColor],
    fontScale: FONT_SCALE[values.fontSize],
    performanceMode: values.performanceMode,
    analysisTimeS: values.analysisTime,
  };
}
