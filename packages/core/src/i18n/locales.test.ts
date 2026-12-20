import { describe, expect, it } from '@jest/globals';

import { EN_MESSAGES } from './en.ts';
import { isGenderedLocale, isGenderedTable, LOCALES, localizationFor, MESSAGE_TABLES, messagesFor, normalizeTag, resolveLocale, SHIPPED_LOCALE_TAGS } from './locales.ts';
import type { LocaleTag } from './locales.ts';
import type { MessageKey, MessageTable } from './messages.ts';

describe('isGenderedLocale (FR-037)', () => {
  it('is true for es and false for en with the imported tables; every shipped tag has a table (008 widens 003)', () => {
    expect(isGenderedLocale('es')).toBe(true);
    expect(isGenderedLocale('en')).toBe(false);
    expect(Object.keys(MESSAGE_TABLES)).toEqual([...SHIPPED_LOCALE_TAGS]);
  });

  it('is computed from the tables: equal pairs are not gendered, one differing pair is', () => {
    const same: Record<string, string> = {};
    for (const key of Object.keys(EN_MESSAGES) as MessageKey[]) if (key.endsWith('_feminine') || key.endsWith('_masculine')) same[key] = 'same';
    expect(isGenderedTable(same as Partial<MessageTable>)).toBe(false);
    expect(isGenderedTable({ ...(same as Partial<MessageTable>), 'result.character_kind_feminine': 'Amable-a' })).toBe(true);
  });
});

// contracts/localization-core.md § Matching (tasks T012; FR-008, US1 AC4-5).
describe('resolveLocale', () => {
  const both: readonly (readonly [readonly string[], LocaleTag])[] = [
    [['eu-ES', 'es-ES'], 'es'],
    [['es-MX'], 'es'],
    [['ar-SA'], 'ar'],
    [['ar-EG'], 'ar-EG'],
    [['de-CH'], 'de'],
    [['xx'], 'en'],
    [['in-ID'], 'id'],
    [['he-IL'], 'he'],
    [['iw'], 'he'],
    [['nb-NO'], 'nb'],
    [['no'], 'nb'],
    [['tl-PH'], 'fil'],
    [['fil-PH'], 'fil'],
    [['pcm-NG'], 'pcm'],
    [['zh-Hans-CN'], 'zh-Hans'],
    [['zh-CN'], 'zh-Hans'],
    [['zh_CN'], 'zh-Hans'],
    [['zh-SG'], 'zh-Hans'],
    [['zh-Hant-TW'], 'zh-Hant'],
    [['zh-TW'], 'zh-Hant'],
    [['zh-HK'], 'zh-Hant'],
    [['zh-MO'], 'zh-Hant'],
    [[], 'en'],
    [['en-IN'], 'en'],
    [['en-GB'], 'en-GB'],
    [['pt-BR'], 'pt'],
    [['sr-Latn'], 'sr'],
    [['sr-Latn-RS'], 'sr'],
    [['EN_gb'], 'en-GB'],
    [['xx', 'yy', 'ja-JP'], 'ja'],
  ];

  it.each(['ios', 'android'] as const)('matches every contract vector on %s', (platform) => {
    for (const [preferred, expected] of both) expect([preferred, resolveLocale(preferred, platform)]).toEqual([preferred, expected]);
  });

  it('reads bare zh as Simplified on iOS and Traditional on Android', () => {
    expect(resolveLocale(['zh'], 'ios')).toBe('zh-Hans');
    expect(resolveLocale(['zh'], 'android')).toBe('zh-Hant');
  });
});

describe('normalizeTag', () => {
  it('canonicalises case, separators, legacy codes and Chinese scripts', () => {
    expect(normalizeTag('in-ID', 'ios')).toBe('id-ID');
    expect(normalizeTag('iw', 'android')).toBe('he');
    expect(normalizeTag('no', 'ios')).toBe('nb');
    expect(normalizeTag('tl', 'ios')).toBe('fil');
    expect(normalizeTag('zh-TW', 'ios')).toBe('zh-Hant-TW');
    expect(normalizeTag('zh_CN', 'android')).toBe('zh-Hans-CN');
    expect(normalizeTag('zh', 'ios')).toBe('zh-Hans');
    expect(normalizeTag('zh', 'android')).toBe('zh-Hant');
    expect(normalizeTag('sr-latn-rs', 'ios')).toBe('sr-Latn-RS');
    expect(normalizeTag('', 'ios')).toBe('');
  });
});

describe('messagesFor and localizationFor (FR-009)', () => {
  it('falls back ar-EG → ar → en', () => {
    const arEg = messagesFor('ar-EG');
    const ar = messagesFor('ar');
    expect(LOCALES['ar-EG'].parent).toBe('ar');
    // A key ar-EG lacks but ar has comes from ar; a key neither has comes from English.
    const own = MESSAGE_TABLES['ar-EG'];
    const key = (Object.keys(MESSAGE_TABLES.ar) as MessageKey[]).find((k) => own[k] === undefined);
    if (key) expect(arEg(key)).toBe(ar(key));
    const custom = messagesFor('ar-EG', { table: {} });
    expect(custom('classifier.age')).toBe(ar('classifier.age'));
    expect(messagesFor('en-GB', { table: {} })('live.noFace')).toBe(EN_MESSAGES['live.noFace']);
  });

  it('formats params with the locale digits', () => {
    expect(messagesFor('ar-EG')('result.age.single', { age: 31 })).toContain('٣١');
    expect(messagesFor('en')('result.age.single', { age: 31 })).toBe('Apparent age: 31');
  });

  it('describes a locale: tag, format locale, direction, gendered', () => {
    const ar = localizationFor('ar');
    expect(ar).toMatchObject({ tag: 'ar', formatLocale: 'ar', direction: 'rtl', genderedLocale: LOCALES.ar.genderedForms });
    expect(localizationFor('ja')).toMatchObject({ tag: 'ja', direction: 'ltr' });
    for (const tag of ['ar', 'ar-EG', 'fa', 'he', 'ur'] as const) expect(LOCALES[tag].direction).toBe('rtl');
    expect(localizationFor('en').genderedLocale).toBe(false);
    expect(localizationFor('es').genderedLocale).toBe(true);
  });

  it('accepts a custom definition (pseudo-locales in test builds)', () => {
    const custom = localizationFor({ tag: 'ar-XB', table: { 'live.noFace': '[x]' }, formatLocale: 'en', direction: 'rtl' });
    expect(custom).toMatchObject({ tag: 'ar-XB', formatLocale: 'en', direction: 'rtl' });
    expect(custom.messages('live.noFace')).toBe('[x]');
    expect(custom.messages('lens.back')).toBe('Back camera');
  });
});
