import { describe, expect, it } from '@jest/globals';

import { COLOR_HEX, COLOR_KEYS, DEFAULT_SETTINGS, FONT_SCALE, FONT_SIZE_KEYS, SETTING_DEFINITIONS, SETTING_NAMES, SETTINGS_STORAGE_KEYS } from './definitions.ts';

describe('SETTING_DEFINITIONS (data-model.md § SettingDefinition)', () => {
  it('has the seven settings in Settings order with the US1 AC1 defaults', () => {
    expect(Object.keys(SETTING_DEFINITIONS)).toEqual(['boxLineWidth', 'boxColor', 'fontColor', 'fontSize', 'performanceMode', 'analysisTime', 'inAppReview']);
    expect(SETTING_NAMES).toEqual(Object.keys(SETTING_DEFINITIONS));
    expect(SETTING_DEFINITIONS.boxLineWidth).toEqual({ key: 'settings.boxLineWidth', kind: 'number', default: 5, min: 1, max: 20, decimals: 1 });
    expect(SETTING_DEFINITIONS.analysisTime).toEqual({ key: 'settings.analysisTime', kind: 'number', default: 5, min: 1, max: 30, decimals: 0 });
    expect(SETTING_DEFINITIONS.boxColor).toMatchObject({ kind: 'choice', default: 'green', options: COLOR_KEYS });
    expect(SETTING_DEFINITIONS.fontColor).toMatchObject({ kind: 'choice', default: 'white', options: COLOR_KEYS });
    expect(SETTING_DEFINITIONS.fontSize).toMatchObject({ kind: 'choice', default: 'medium', options: FONT_SIZE_KEYS });
    expect(SETTING_DEFINITIONS.performanceMode).toMatchObject({ kind: 'choice', default: 'fast', options: ['fast', 'accurate'] });
    expect(SETTING_DEFINITIONS.inAppReview).toEqual({ key: 'settings.inAppReview', kind: 'switch', default: true });
  });

  it('stores under the settings.* keys', () => {
    expect(SETTINGS_STORAGE_KEYS).toEqual({
      boxLineWidth: 'settings.boxLineWidth',
      boxColor: 'settings.boxColor',
      fontColor: 'settings.fontColor',
      fontSize: 'settings.fontSize',
      performanceMode: 'settings.performanceMode',
      analysisTime: 'settings.analysisTime',
      inAppReview: 'settings.inAppReview',
    });
    for (const name of SETTING_NAMES) expect(SETTING_DEFINITIONS[name].key).toBe(SETTINGS_STORAGE_KEYS[name]);
  });

  it('DEFAULT_SETTINGS are the US1 AC1 defaults and match the definitions', () => {
    expect(DEFAULT_SETTINGS).toEqual({ boxLineWidth: 5, boxColor: 'green', fontColor: 'white', fontSize: 'medium', performanceMode: 'fast', analysisTime: 5, inAppReview: true });
    for (const name of SETTING_NAMES) expect(DEFAULT_SETTINGS[name]).toBe(SETTING_DEFINITIONS[name].default);
  });
});

describe('colours and font sizes (research §3, FR-011, FR-013)', () => {
  it('lists the colours in the native order with Android Color values', () => {
    expect(COLOR_KEYS).toEqual(['red', 'green', 'blue', 'yellow', 'black', 'white', 'darkGray', 'lightGray', 'cyan', 'magenta', 'transparent']);
    expect(COLOR_HEX).toEqual({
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
    });
  });

  it('lists the font sizes very large → very small with the FR-013 multipliers', () => {
    expect(FONT_SIZE_KEYS).toEqual(['veryLarge', 'large', 'medium', 'small', 'verySmall']);
    expect(FONT_SCALE).toEqual({ veryLarge: 1.5, large: 1.25, medium: 1.0, small: 0.75, verySmall: 0.5 });
  });
});
