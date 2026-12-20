// The seeded failure of quickstart §2 (008 US7 AC2; T102, T109): on a temporary copy of the records,
// a renamed placeholder in fr and a deleted key in sw are reported with locale, key and placeholder.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { EN_MESSAGES } from '@facebreak/core';

import { tableProblems } from '../../packages/core/src/i18n/catalogue-rules.ts';

import { messageKeySet } from './build.ts';
import type { RecordFile, TranslationRecord } from './records.ts';
import { loadRecords, RECORDS_DIR, renderRecordFile, tableOf } from './records.ts';
import { releaseRuleViolations } from './release-rules.ts';

const repoRoot = resolve(__dirname, '..', '..');
const KEY = 'settings.analysisTime.value';
const english = EN_MESSAGES as unknown as Readonly<Record<string, string>>;

type MutableRecordFile = Omit<RecordFile, 'entries'> & { entries: Record<string, TranslationRecord> };

function edit(dir: string, tag: string, change: (file: MutableRecordFile) => void): void {
  const path = join(dir, `${tag}.json`);
  const file = JSON.parse(readFileSync(path, 'utf8')) as MutableRecordFile;
  change(file);
  writeFileSync(path, renderRecordFile(file));
}

describe('seeded catalogue failure (quickstart §2)', () => {
  let dir: string;
  let deleted: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'facebreak-i18n-seeded-'));
    cpSync(join(repoRoot, ...RECORDS_DIR), dir, { recursive: true });
    // fr: {n} renamed to {count} (written as a machine entry when fr has no value yet).
    edit(dir, 'fr', (file) => {
      const current = file.entries[KEY]?.value ?? english[KEY] ?? '';
      file.entries[KEY] = { value: current.replaceAll('{n', '{count'), origin: 'machine', batch: 'seeded', review: 'reviewed' };
    });
    // sw: the first key with a value is deleted.
    edit(dir, 'sw', (file) => {
      deleted = Object.keys(file.entries).find((k) => file.entries[k]?.value !== undefined) ?? '';
      delete file.entries[deleted];
    });
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('reports the renamed placeholder with locale, key and both names', () => {
    const records = loadRecords(dir, messageKeySet());
    const fr = records.get('fr');
    if (!fr) throw new Error('no fr record');
    expect(tableProblems('fr', tableOf(fr), english, 'fr')).toContain(`fr ${KEY}: renamed placeholder {n} to {count}`);
  });

  it('reports the deleted sw key as missing, which the unchanged records do not', () => {
    const seeded = releaseRuleViolations(loadRecords(dir, messageKeySet()), english);
    const original = releaseRuleViolations(loadRecords(join(repoRoot, ...RECORDS_DIR), messageKeySet()), english);
    expect(deleted).not.toBe('');
    expect(seeded).toContain(`sw ${deleted}: missing (C1)`);
    expect(original).not.toContain(`sw ${deleted}: missing (C1)`);
  });
});
