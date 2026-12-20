// i18n:status, i18n:glossary and the release rules C1, C10, C11 (008 FR-023, FR-025, FR-026; T068, T073).
import { describe, expect, it } from '@jest/globals';

import { buildGlossary, BRAND_RULE, renderGlossary } from './glossary.ts';
import type { RecordFile } from './records.ts';
import { releaseRuleViolations, visibleEnglish } from './release-rules.ts';
import { i18nReport, renderStatus } from './status.ts';

const ENGLISH = { 'settings.title': 'Settings', 'classifier.age': 'Age', 'bar.share': 'Share', 'about.version': 'Version {version}' };
const record = (locale: string, entries: RecordFile['entries'], folder: string | null = `values-${locale}`): RecordFile => ({ locale, native: { repo: 'x', commit: 'c', folder }, entries });
const native = (value: string) => ({ value, origin: 'native' as const, native: { names: ['n'], text: [value] } });

const COMPLETE = new Map<string, RecordFile>([
  ['de', record('de', { 'settings.title': native('Einstellungen'), 'classifier.age': native('Alter'), 'bar.share': native('Teilen'), 'about.version': { value: 'Version {version}', origin: 'machine', batch: 'b', review: 'reviewed', identicalToEnglish: 'same word in German' } })],
  ['en-GB', record('en-GB', { 'settings.title': native('Settings') })],
]);

describe('releaseRuleViolations (C1, C10, C11)', () => {
  it('passes a complete, reviewed, marked fixture (a regional English child inherits from en)', () => {
    expect(releaseRuleViolations(COMPLETE, ENGLISH)).toEqual([]);
  });

  it('names locale and key for a missing value, an unreviewed machine entry and an unmarked identical value', () => {
    const records = new Map(COMPLETE);
    records.set('pcm', record('pcm', { 'settings.title': native('Settings'), 'classifier.age': { value: 'Ej', origin: 'machine', batch: 'b', review: 'pending' }, 'bar.share': { origin: 'machine', batch: 'b', review: 'reviewed', fallback: 'awaiting translation' } }));
    expect(releaseRuleViolations(records, ENGLISH)).toEqual([
      'pcm about.version: missing (C1)',
      'pcm classifier.age: machine entry not reviewed (C10)',
      'pcm settings.title: identical to English and not marked (C11)',
      'C11: weak locales with unmarked identical-to-English values: pcm 1',
    ]);
  });

  it('counts a value equal to the English a user sees in a shipped English locale, not only the English source (SC-004)', () => {
    const records = new Map(COMPLETE);
    records.set('en-US', record('en-US', { 'bar.share': native('Share Results') }));
    records.set('pcm', record('pcm', { 'settings.title': { ...native('Settings'), identicalToEnglish: 'same in this language' }, 'classifier.age': native('Age Wey Dey'), 'bar.share': native('Share Results'), 'about.version': native('Vershon {version}') }));
    expect(releaseRuleViolations(records, ENGLISH)).toEqual(['pcm bar.share: identical to English and not marked (C11)', 'C11: weak locales with unmarked identical-to-English values: pcm 1']);
    expect(i18nReport(records, { imported: 0, fragments: 0, retired: 0, superseded: 0, total: 0 }, ENGLISH).locales.find((l) => l.tag === 'pcm')?.identicalToEnglishUnmarked).toBe(1);
  });
});

describe('visibleEnglish', () => {
  it('lists the English source first, then each distinct value of the English locales, and ignores other locales', () => {
    const records = new Map([
      ['de', record('de', { 'bar.share': native('Teilen') })],
      ['en-GB', record('en-GB', { 'bar.share': native('Share Results'), 'settings.title': native('Settings') })],
      ['en-US', record('en-US', { 'bar.share': native('Share Results') })],
    ]);
    expect(visibleEnglish(records, ENGLISH)).toMatchObject({ 'bar.share': ['Share', 'Share Results'], 'settings.title': ['Settings'] });
  });
});

describe('i18nReport', () => {
  it('counts entries by origin, fallbacks, unmarked identical values and pending reviews', () => {
    const records = new Map([['fil', record('fil', { 'settings.title': native('Settings'), 'classifier.age': { value: 'Edad', origin: 'machine', batch: 'b', review: 'pending' }, 'bar.share': { origin: 'human', fallback: 'later' } })]]);
    const report = i18nReport(records, { imported: 388, fragments: 4, retired: 16, superseded: 51, total: 459 }, ENGLISH);
    expect(report).toEqual({
      cldr: '49.0.0',
      locales: [{ tag: 'fil', byOrigin: { native: 1, derived: 0, machine: 1, human: 1 }, fallbackMarked: 1, identicalToEnglishUnmarked: 1, pendingReview: 1 }],
      native: { imported: 388, fragments: 4, retired: 16, superseded: 51, total: 459 },
    });
    expect(report.native.imported + report.native.fragments + report.native.retired + report.native.superseded).toBe(report.native.total);
    expect(renderStatus(report, [])).toContain('release rules C1, C10, C11: pass');
  });
});

describe('buildGlossary', () => {
  it('lists the classifier names and the product terms per locale, sorted and deterministic, with the brand rule', () => {
    const records = new Map([['de', record('de', { 'classifier.age': native('Alter'), 'settings.title': native('Einstellungen') })]]);
    const strings = new Map([['live_video', 'Live-Video'], ['share_results', 'Ergebnisse teilen']]);
    const glossary = buildGlossary(records, () => strings);
    expect(glossary.brand).toBe(BRAND_RULE);
    const de = glossary.locales.de ?? {};
    expect(Object.keys(de)).toEqual([...Object.keys(de)].sort());
    expect(Object.keys(de).filter((k) => k.startsWith('classifier.'))).toHaveLength(11);
    expect(de).toMatchObject({ 'classifier.age': 'Alter', Settings: 'Einstellungen', Share: 'Ergebnisse teilen', 'Live Video': 'Live-Video', 'Photo Analysis': null });
    for (const term of ['Premium', 'Free', 'Settings', 'Share', 'Live Video', 'Photo Analysis']) expect(de).toHaveProperty([term]);
    expect(renderGlossary(glossary)).toBe(renderGlossary(buildGlossary(records, () => strings)));
  });
});
