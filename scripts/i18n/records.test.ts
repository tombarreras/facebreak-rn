// 008 data-model.md § Translation record rules: the record loader (tasks T017).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { RecordFile } from './records.ts';
import { loadRecords, recordProblems, RecordError, renderRecordFile, tableOf } from './records.ts';

const KEYS = new Set(['a.key', 'b.key', 'c.key']);
const HEADER = { repo: 'tombarreras/facebreak', commit: 'abc', folder: 'values-xx' };

function file(entries: Record<string, unknown>): unknown {
  return { locale: 'xx', native: HEADER, entries };
}

describe('recordProblems', () => {
  it('accepts a valid file', () => {
    expect(
      recordProblems(
        file({
          'a.key': { value: 'A', origin: 'native', native: { names: ['a'], text: ['A'] } },
          'b.key': { value: 'B', origin: 'machine', batch: 'x', review: 'pending' },
          'c.key': { origin: 'machine', review: 'reviewed', fallback: 'awaiting translation' },
        }),
        KEYS,
        'xx',
      ),
    ).toEqual([]);
  });

  it('requires exactly one of value and fallback, with a reason', () => {
    expect(recordProblems(file({ 'a.key': { origin: 'human' } }), KEYS)).toEqual(['xx a.key: exactly one of "value" and "fallback" is required']);
    expect(recordProblems(file({ 'a.key': { origin: 'human', value: 'x', fallback: 'r' } }), KEYS)).toContain('xx a.key: exactly one of "value" and "fallback" is required');
    expect(recordProblems(file({ 'a.key': { origin: 'human', fallback: ' ' } }), KEYS)).toEqual(['xx a.key: fallback needs a non-empty reason']);
  });

  it('requires review for machine and derived entries', () => {
    expect(recordProblems(file({ 'a.key': { value: 'x', origin: 'machine' } }), KEYS)).toEqual(['xx a.key: machine entry needs "review"']);
    expect(recordProblems(file({ 'a.key': { value: 'x', origin: 'derived', native: { names: ['a'], text: ['x'] } } }), KEYS)).toEqual(['xx a.key: derived entry needs "review"']);
  });

  it('rejects unknown keys, unsorted keys, unknown fields and bad evidence', () => {
    expect(recordProblems(file({ 'z.key': { value: 'x', origin: 'human' } }), KEYS)).toEqual(['xx z.key: unknown key']);
    expect(recordProblems(file({ 'b.key': { value: 'x', origin: 'human' }, 'a.key': { value: 'x', origin: 'human' } }), KEYS)).toEqual(['xx: entries are not sorted by key']);
    expect(recordProblems(file({ 'a.key': { value: 'x', origin: 'human', colour: 'red' } }), KEYS)).toEqual(['xx a.key: unknown field "colour"']);
    expect(recordProblems(file({ 'a.key': { value: 'x', origin: 'native' } }), KEYS)).toEqual(['xx a.key: native entry needs native evidence']);
    expect(recordProblems(file({ 'a.key': { value: 'x', origin: 'native', native: { names: ['a'], text: [] } } }), KEYS)).toEqual(['xx a.key: bad native evidence']);
    expect(recordProblems(file({ 'a.key': { value: 'x', origin: 'robot' } }), KEYS)).toEqual(['xx a.key: bad origin "robot"']);
  });

  it('checks the file name against the locale', () => {
    expect(recordProblems(file({}), KEYS, 'yy')).toEqual(['xx: file name says yy']);
  });
});

describe('loadRecords and renderRecordFile', () => {
  it('loads every file and throws a RecordError listing every problem', () => {
    const dir = mkdtempSync(join(tmpdir(), 'records-'));
    try {
      const good: RecordFile = { locale: 'xx', native: HEADER, entries: { 'a.key': { value: 'A', origin: 'human' } } };
      writeFileSync(join(dir, 'xx.json'), renderRecordFile(good));
      expect(loadRecords(dir, KEYS).get('xx')).toEqual(good);
      writeFileSync(join(dir, 'yy.json'), '{ nope');
      expect(() => loadRecords(dir, KEYS)).toThrow(RecordError);
      expect(() => loadRecords(dir, KEYS)).toThrow(/yy: invalid JSON/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('renders sorted keys, fixed field order, two spaces and a trailing newline', () => {
    const text = renderRecordFile({ locale: 'xx', native: HEADER, entries: { 'b.key': { review: 'reviewed', origin: 'machine', value: 'B', batch: 'q' } as never, 'a.key': { value: 'A', origin: 'human' } } });
    expect(text.indexOf('"a.key"')).toBeLessThan(text.indexOf('"b.key"'));
    expect(text).toContain('"value": "B",\n      "origin": "machine",\n      "batch": "q",\n      "review": "reviewed"');
    expect(text.endsWith('}\n')).toBe(true);
  });

  it('turns a file into a table without fallback-marked entries', () => {
    expect(tableOf({ locale: 'xx', native: HEADER, entries: { 'a.key': { value: 'A', origin: 'human' }, 'b.key': { origin: 'human', fallback: 'later' } } })).toEqual({ 'a.key': 'A' });
  });
});
