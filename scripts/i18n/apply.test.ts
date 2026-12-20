// i18n:apply and i18n:review (008 contracts/import-and-records.md § Batch format; T067).
import { describe, expect, it } from '@jest/globals';

import type { Batch } from './apply.ts';
import { applyBatch, BatchError, batchShapeProblems } from './apply.ts';
import type { RecordFile } from './records.ts';
import { markReviewed, ReviewError } from './review.ts';

const ENGLISH = { 'settings.title': 'Settings', 'settings.analysisTime.value': '{n, plural, one {# second} other {# seconds}}', 'about.app': 'FaceBreak', 'bar.live': 'Live camera' };

const record = (locale: string, entries: RecordFile['entries']): RecordFile => ({ locale, native: { repo: 'x', commit: 'c', folder: `values-${locale}` }, entries });

const RECORDS = new Map<string, RecordFile>([
  ['de', record('de', { 'settings.title': { value: 'Einstellungen', origin: 'native', native: { names: ['menu_item_settings'], text: ['Einstellungen'] } } })],
  ['pl', record('pl', {})],
  ['pcm', record('pcm', { 'bar.live': { value: 'Live camera', origin: 'native', native: { names: ['x'], text: ['Live camera'] } } })],
  ['sw', record('sw', {})],
]);

const batch = (partial: Partial<Batch>): Batch => ({ batch: 'b1', origin: 'machine', ...partial });

describe('applyBatch', () => {
  it('writes machine values with the batch id and pending review', () => {
    const out = applyBatch(RECORDS, batch({ entries: { pl: { 'settings.title': 'Ustawienia' } } }), ENGLISH);
    expect(out.get('pl')?.entries['settings.title']).toEqual({ value: 'Ustawienia', origin: 'machine', batch: 'b1', review: 'pending' });
    expect(out.get('de')).toBe(RECORDS.get('de'));
  });

  it('keeps the native evidence as replacedNative when a value replaces a native entry (FR-025)', () => {
    const out = applyBatch(RECORDS, batch({ origin: 'human', entries: { de: { 'settings.title': 'Optionen' } } }), ENGLISH);
    expect(out.get('de')?.entries['settings.title']).toEqual({ value: 'Optionen', origin: 'human', replacedNative: { text: ['Einstellungen'] }, batch: 'b1', review: 'pending' });
  });

  it('keeps the native evidence of a derived entry it replaces, so a re-import sees no conflict (FR-025)', () => {
    const zh = new Map([...RECORDS, ['zh-Hans', record('zh-Hans', { 'settings.title': { value: '设定', origin: 'derived', native: { names: ['menu_item_settings'], text: ['設定'] }, derivedFrom: 'opencc tw→cn', review: 'pending' } })]]);
    const out = applyBatch(zh, batch({ entries: { 'zh-Hans': { 'settings.title': '设置' } } }), ENGLISH);
    expect(out.get('zh-Hans')?.entries['settings.title']).toEqual({ value: '设置', origin: 'machine', replacedNative: { text: ['設定'] }, batch: 'b1', review: 'pending' });
  });

  it('marks identical-to-English values and fallbacks with their reasons', () => {
    const out = applyBatch(RECORDS, batch({ identicalToEnglish: { pcm: { 'bar.live': 'loanword' } }, fallback: { sw: { 'settings.title': 'awaiting translation' } } }), ENGLISH);
    expect(out.get('pcm')?.entries['bar.live']).toMatchObject({ value: 'Live camera', identicalToEnglish: 'loanword' });
    expect(out.get('sw')?.entries['settings.title']).toEqual({ origin: 'machine', batch: 'b1', review: 'pending', fallback: 'awaiting translation' });
    expect(out.get('sw')?.entries['settings.title']?.value).toBeUndefined();
  });

  it.each([
    ['a renamed placeholder', { pl: { 'settings.analysisTime.value': '{x, plural, one {# sekunda} few {# sekundy} many {# sekund} other {# sekundy}}' } }],
    ['a missing plural category', { pl: { 'settings.analysisTime.value': '{n, plural, one {# sekunda} other {# sekundy}}' } }],
    ['a translated brand', { pl: { 'about.app': 'TwarzLamacz' } }],
    ['an unknown key', { pl: { 'no.such.key': 'x' } }],
    ['an unknown locale', { xx: { 'settings.title': 'x' } }],
  ])('rejects the whole batch for %s', (_name, entries) => {
    expect(() => applyBatch(RECORDS, batch({ entries: { ...entries, de: { 'settings.title': 'Optionen' } } }), ENGLISH)).toThrow(BatchError);
  });

  it('checks the batch shape', () => {
    expect(batchShapeProblems({ batch: 'b', origin: 'machine', entries: { de: { k: 'v' } } })).toEqual([]);
    expect(batchShapeProblems({ origin: 'robot' })).toEqual(['batch: missing "batch" id', 'batch: origin must be machine or human']);
    expect(batchShapeProblems({ batch: 'b', origin: 'human', fallback: { sw: { k: '' } } })).toEqual(['batch: fallback.sw.k must be a non-empty string']);
  });
});

describe('markReviewed', () => {
  const applied = applyBatch(RECORDS, batch({ entries: { pl: { 'settings.title': 'Ustawienia' }, de: { 'bar.live': 'Live-Kamera' } } }), ENGLISH);

  it('flips every entry of a batch to reviewed', () => {
    const out = markReviewed(applied, { batch: 'b1' });
    expect(out.get('pl')?.entries['settings.title']?.review).toBe('reviewed');
    expect(out.get('de')?.entries['bar.live']?.review).toBe('reviewed');
    expect(out.get('de')?.entries['settings.title']?.review).toBeUndefined();
  });

  it('flips chosen keys of one locale', () => {
    expect(markReviewed(applied, { locale: 'pl', keys: ['settings.title'] }).get('pl')?.entries['settings.title']?.review).toBe('reviewed');
  });

  it('rejects an unknown batch, locale or key', () => {
    expect(() => markReviewed(applied, { batch: 'nope' })).toThrow(ReviewError);
    expect(() => markReviewed(applied, { locale: 'xx', keys: ['settings.title'] })).toThrow(ReviewError);
    expect(() => markReviewed(applied, { locale: 'pl', keys: ['bar.live'] })).toThrow(ReviewError);
  });
});
