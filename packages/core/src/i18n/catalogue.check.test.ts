// The catalogue suite over the core's data (008 contracts/checks.md C2-C7, C12-C16; FR-011, FR-012,
// FR-014, FR-015, FR-021, FR-024, FR-030, FR-032; tasks T018). Record-side rules (C1, C8, C9, C10,
// C11) run in scripts/i18n/records.check.test.ts. Every failure names `<tag> <key>:`.
import { describe, expect, it } from '@jest/globals';

import { EXCEPTION_LIKE, tableProblems, valueProblems } from './catalogue-rules.ts';
import { NUMBER_DATA, PLURAL_RULES } from './cldr-data.ts';
import { EN_MESSAGES } from './en.ts';
import { genderedPairs, isGenderedTable } from './gendered.ts';
import { LOCALES, MESSAGE_TABLES, messagesFor, SHIPPED_LOCALE_TAGS, tableChain } from './locales.ts';
import { MESSAGE_KEYS } from './messages.ts';
import { placeholdersOf } from './message-format.ts';
import { formatPercent } from './percent.ts';
import { pseudoLocalize } from './pseudo.ts';

const english = EN_MESSAGES as Readonly<Record<string, string>>;

describe('catalogue rules on the generated tables', () => {
  it('C2-C7, C15: every value is non-empty, parses, keeps the English placeholders, plurals and brand, and has no exception text', () => {
    const problems: string[] = [];
    for (const tag of SHIPPED_LOCALE_TAGS) {
      if (tag === 'en') continue;
      problems.push(...tableProblems(tag, MESSAGE_TABLES[tag], english, LOCALES[tag].language));
    }
    expect(problems).toEqual([]);
  });

  it('C6: every English value parses', () => {
    for (const key of MESSAGE_KEYS) expect(() => placeholdersOf(EN_MESSAGES[key])).not.toThrow();
  });

  it('the rules name locale, key and placeholder', () => {
    expect(tableProblems('xx', { 'no.such': 'x' }, english, 'en')).toEqual(['xx no.such: extra key']);
    expect(valueProblems('fr', 'settings.analysisTime.value', EN_MESSAGES['settings.analysisTime.value'], '{x, plural, one {# seconde} other {# secondes}}', 'fr')).toContain(
      'fr settings.analysisTime.value: renamed placeholder {n} to {x}',
    );
    expect(valueProblems('de', 'result.age.single', EN_MESSAGES['result.age.single'], 'Alter:', 'de')).toEqual(['de result.age.single: missing {age}']);
    expect(valueProblems('de', 'live.noFace', EN_MESSAGES['live.noFace'], 'Kein {x}', 'de')).toEqual(['de live.noFace: extra {x}']);
    expect(valueProblems('de', 'live.noFace', EN_MESSAGES['live.noFace'], ' ', 'de')).toEqual(['de live.noFace: empty value']);
    expect(valueProblems('de', 'live.noFace', EN_MESSAGES['live.noFace'], 'a } b', 'de')[0]).toMatch(/^de live.noFace: does not parse/);
    expect(valueProblems('pl', 'settings.analysisTime.value', EN_MESSAGES['settings.analysisTime.value'], '{n, plural, one {# sekunda} other {# sekund}}', 'pl')).toEqual([
      'pl settings.analysisTime.value: plural {n} lacks the "few" category pl needs',
      'pl settings.analysisTime.value: plural {n} lacks the "many" category pl needs',
    ]);
    expect(valueProblems('ja', 'settings.analysisTime.value', EN_MESSAGES['settings.analysisTime.value'], '{n, plural, one {#秒} other {#秒}}', 'ja')).toEqual([
      'ja settings.analysisTime.value: plural {n} has "one", which ja does not use',
    ]);
    expect(valueProblems('de', 'premium.product.name', EN_MESSAGES['premium.product.name'], 'Facebreak Premium', 'de')).toContain('de premium.product.name: the brand FaceBreak is missing or altered');
    expect(valueProblems('de', 'share.failed', EN_MESSAGES['share.failed'], 'java.io.IOException: boom', 'de')).toContain('de share.failed: contains exception-like text');
    expect(EXCEPTION_LIKE.test('at com.x.Y.run(Y.kt:12)')).toBe(true);
  });
});

describe('C12: gendered forms (FR-020, FR-021, US6 AC2)', () => {
  it('genderedForms equals isGenderedTable over each table chain', () => {
    for (const tag of SHIPPED_LOCALE_TAGS) {
      const [own = {}, ...rest] = tableChain(tag);
      expect([tag, LOCALES[tag].genderedForms]).toEqual([tag, tag === 'en' ? false : isGenderedTable(own, ...rest)]);
    }
  });

  it('a non-gendered locale renders feminine and masculine identically', () => {
    for (const tag of SHIPPED_LOCALE_TAGS) {
      if (LOCALES[tag].genderedForms) continue;
      const messages = messagesFor(tag);
      for (const [masculine, feminine] of genderedPairs()) expect([tag, masculine, messages(feminine)]).toEqual([tag, masculine, messages(masculine)]);
    }
  });
});

describe('C13, C14: locales and CLDR coverage (FR-002, FR-012)', () => {
  it('every shipped tag has a definition and a table; regional children have a parent', () => {
    expect(Object.keys(LOCALES)).toEqual([...SHIPPED_LOCALE_TAGS]);
    expect(Object.keys(MESSAGE_TABLES)).toEqual([...SHIPPED_LOCALE_TAGS]);
    for (const tag of SHIPPED_LOCALE_TAGS) {
      const definition = LOCALES[tag];
      expect(definition.tag).toBe(tag);
      if (definition.parent !== null) expect(LOCALES[definition.parent].parent).toBeNull();
      if (tag !== 'en' && tag !== 'zh-Hans') expect([tag, definition.nativeFolder?.startsWith('values-')]).toEqual([tag, true]);
    }
    expect(SHIPPED_LOCALE_TAGS).not.toContain('en-XA');
    expect(SHIPPED_LOCALE_TAGS).not.toContain('ar-XB');
  });

  it('CLDR has number data for every shipped tag and plural rules for every language', () => {
    for (const tag of SHIPPED_LOCALE_TAGS) {
      expect([tag, NUMBER_DATA[tag] !== undefined]).toEqual([tag, true]);
      expect([tag, PLURAL_RULES[LOCALES[tag].language] !== undefined]).toEqual([tag, true]);
    }
  });

  it('en and es percent output equals 003 (the display goldens pin it)', () => {
    for (let n = 0; n <= 100; n++) {
      expect(formatPercent(n / 100, 'en')).toBe(`${n}%`);
      expect(formatPercent(n / 100, 'es')).toBe(`${n}\u00a0%`);
    }
  });
});

describe('C16: pseudo-localisation of English (FR-032)', () => {
  it('keeps placeholders and expands at least 40 % and 4 characters', () => {
    for (const key of MESSAGE_KEYS) {
      const english = EN_MESSAGES[key];
      const pseudo = pseudoLocalize(english, 'accented');
      expect([key, [...placeholdersOf(pseudo).entries()]]).toEqual([key, [...placeholdersOf(english).entries()]]);
      expect([key, pseudo.length >= Math.max(Math.ceil(english.length * 1.4), english.length + 4)]).toEqual([key, true]);
    }
  });
});
