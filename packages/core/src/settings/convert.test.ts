import { describe, expect, it } from '@jest/globals';

import { DEFAULT_LIVE_SETTINGS } from '../live/settings.ts';
import { describeOverlayStyle, isValidSetting, loadSettings, serializeSetting, toLiveSettings } from './convert.ts';
import { COLOR_HEX, COLOR_KEYS, DEFAULT_SETTINGS, FONT_SCALE, FONT_SIZE_KEYS, SETTING_NAMES, SETTINGS_STORAGE_KEYS } from './definitions.ts';

const VALID: Record<string, string> = {
  'settings.boxLineWidth': '12',
  'settings.boxColor': 'red',
  'settings.fontColor': 'yellow',
  'settings.fontSize': 'veryLarge',
  'settings.performanceMode': 'accurate',
  'settings.analysisTime': '10',
  'settings.inAppReview': 'off',
};
const VALID_VALUES = { boxLineWidth: 12, boxColor: 'red', fontColor: 'yellow', fontSize: 'veryLarge', performanceMode: 'accurate', analysisTime: 10, inAppReview: false };

describe('loadSettings (FR-006)', () => {
  it('gives the defaults for an empty snapshot', () => {
    expect(loadSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it('reads every valid value', () => {
    expect(loadSettings(VALID)).toEqual(VALID_VALUES);
  });

  it.each(SETTING_NAMES.map((name) => [name]))('a corrupt %s alone falls back to its default; the others keep their values', (name) => {
    const snapshot = { ...VALID, [SETTINGS_STORAGE_KEYS[name]]: 'corrupt!' };
    expect(loadSettings(snapshot)).toEqual({ ...VALID_VALUES, [name]: DEFAULT_SETTINGS[name] });
  });

  it.each([
    ['settings.boxLineWidth', '7.55'],
    ['settings.boxLineWidth', 'NaN'],
    ['settings.boxLineWidth', '0'],
    ['settings.boxLineWidth', '21'],
    ['settings.boxLineWidth', '7,5'],
    ['settings.analysisTime', '2.5'],
    ['settings.analysisTime', '31'],
    ['settings.boxColor', 'purple'],
    ['settings.boxColor', 'Red'],
    ['settings.fontSize', 'huge'],
    ['settings.performanceMode', 'slow'],
    ['settings.inAppReview', 'true'],
  ])('%s = %j → default', (key, value) => {
    const name = SETTING_NAMES.find((n) => SETTINGS_STORAGE_KEYS[n] === key);
    if (!name) throw new Error(key);
    expect(loadSettings({ [key]: value })[name]).toBe(DEFAULT_SETTINGS[name]);
  });

  it('ignores unknown keys (a future version, the saved classifier, review times)', () => {
    expect(loadSettings({ ...VALID, 'settings.future': 'x', selectedClassifier: 'age', 'review.firstLaunchAt': '1' })).toEqual(VALID_VALUES);
  });

  it('reads the same after a locale change: no labels are stored', () => {
    const before = loadSettings(VALID);
    const after = loadSettings(JSON.parse(JSON.stringify(VALID)) as Record<string, string>);
    expect(after).toEqual(before);
  });

  it('a snapshot whose read throws gives the defaults for that key', () => {
    const snapshot = new Proxy(
      { 'settings.boxColor': 'red' },
      {
        get(target, key) {
          if (key === 'settings.fontColor') throw new Error('unreadable');
          return (target as Record<string | symbol, unknown>)[key];
        },
        has: () => true,
        getOwnPropertyDescriptor: (target, key) => Reflect.getOwnPropertyDescriptor(target, key) ?? { configurable: true, enumerable: true, value: undefined },
      },
    ) as Record<string, string>;
    const values = loadSettings(snapshot);
    expect(values.boxColor).toBe('red');
    expect(values.fontColor).toBe('white');
  });
});

describe('serializeSetting', () => {
  it('writes canonical forms', () => {
    expect(serializeSetting('boxLineWidth', 7.5)).toBe('7.5');
    expect(serializeSetting('boxLineWidth', 12)).toBe('12');
    expect(serializeSetting('analysisTime', 10)).toBe('10');
    expect(serializeSetting('inAppReview', true)).toBe('on');
    expect(serializeSetting('inAppReview', false)).toBe('off');
    expect(serializeSetting('boxColor', 'darkGray')).toBe('darkGray');
  });

  it('round-trips every value through loadSettings', () => {
    const values = loadSettings(VALID);
    const snapshot: Record<string, string> = {};
    for (const name of SETTING_NAMES) snapshot[SETTINGS_STORAGE_KEYS[name]] = serializeSetting(name, values[name] as never);
    expect(loadSettings(snapshot)).toEqual(values);
  });
});

describe('isValidSetting', () => {
  it('accepts allowed values and refuses the rest', () => {
    expect(isValidSetting('boxLineWidth', 7.5)).toBe(true);
    expect(isValidSetting('boxLineWidth', 7.55)).toBe(false);
    expect(isValidSetting('boxLineWidth', 0)).toBe(false);
    expect(isValidSetting('boxLineWidth', Number.NaN)).toBe(false);
    expect(isValidSetting('analysisTime', 2.5)).toBe(false);
    expect(isValidSetting('boxColor', 'purple' as never)).toBe(false);
    expect(isValidSetting('inAppReview', 'on' as never)).toBe(false);
    expect(isValidSetting('inAppReview', false)).toBe(true);
  });
});

describe('toLiveSettings (FR-007)', () => {
  it('the defaults equal 002 DEFAULT_LIVE_SETTINGS (width renamed to points, A-6)', () => {
    expect(toLiveSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_LIVE_SETTINGS);
    expect(toLiveSettings(DEFAULT_SETTINGS).boxWidthPt).toBe(5);
  });

  it.each(COLOR_KEYS.map((key) => [key]))('colour %s converts to its hex for the box and the text', (key) => {
    const live = toLiveSettings({ ...DEFAULT_SETTINGS, boxColor: key, fontColor: key });
    expect(live.boxColor).toBe(COLOR_HEX[key]);
    expect(live.textColor).toBe(COLOR_HEX[key]);
  });

  it.each(FONT_SIZE_KEYS.map((key) => [key]))('font size %s converts to its multiplier', (key) => {
    expect(toLiveSettings({ ...DEFAULT_SETTINGS, fontSize: key }).fontScale).toBe(FONT_SCALE[key]);
  });

  it('passes the mode, width and analysis time through', () => {
    expect(toLiveSettings({ ...DEFAULT_SETTINGS, performanceMode: 'accurate', boxLineWidth: 7.5, analysisTime: 30 })).toMatchObject({
      performanceMode: 'accurate',
      boxWidthPt: 7.5,
      analysisTimeS: 30,
    });
  });
});

describe('describeOverlayStyle (A-24)', () => {
  it('names the keys of the overlay settings', () => {
    expect(describeOverlayStyle(toLiveSettings(DEFAULT_SETTINGS))).toBe('color=green width=5 text=white size=medium');
    expect(describeOverlayStyle(toLiveSettings({ ...DEFAULT_SETTINGS, boxColor: 'red', boxLineWidth: 10, fontColor: 'yellow', fontSize: 'veryLarge' }))).toBe(
      'color=red width=10 text=yellow size=veryLarge',
    );
    expect(describeOverlayStyle({ boxColor: '#00000000', boxWidthPt: 7.5, textColor: '#cccccc', fontScale: 0.5 })).toBe('color=transparent width=7.5 text=lightGray size=verySmall');
  });

  it('shows unknown values as given', () => {
    expect(describeOverlayStyle({ boxColor: '#123456', boxWidthPt: 3, textColor: '#FFFFFF', fontScale: 2 })).toBe('color=#123456 width=3 text=white size=2');
  });
});
