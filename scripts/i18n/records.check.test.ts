// The catalogue suite over the committed translation records (008 contracts/checks.md C8, C9, C13;
// SC-001, FR-001, FR-002, FR-005; tasks T018). C1, C10 and C11 join in T085 (research A-22, A-26).
import { join } from 'node:path';

import { MESSAGE_KEYS, SHIPPED_LOCALE_TAGS } from '@facebreak/core';

import { coverageProblems, evidenceProblems, freshnessProblems } from './catalogue-checks.ts';
import { loadRecords, RECORDS_DIR } from './records.ts';

const REPO = join(__dirname, '..', '..');
const records = loadRecords(join(REPO, ...RECORDS_DIR), new Set<string>(MESSAGE_KEYS));

describe('translation records', () => {
  it('load and validate (data-model.md § Translation record)', () => {
    expect(records.size).toBe(SHIPPED_LOCALE_TAGS.length - 1);
  });

  it('C9: native entries equal their native evidence; derived entries equal their template (SC-001, FR-005)', () => {
    expect(evidenceProblems(records)).toEqual([]);
  });

  it('C8: the generated tables and locale-data.ts are fresh (FR-001)', () => {
    expect(freshnessProblems(REPO, records)).toEqual([]);
  });

  it('C13: the records cover every native folder and zh-Hans (FR-002)', () => {
    expect(coverageProblems(records, SHIPPED_LOCALE_TAGS)).toEqual([]);
  });

  it('the rules name the locale and key', () => {
    const file = records.get('fr');
    if (!file) throw new Error('no fr record');
    const broken = new Map([['fr', { ...file, entries: { ...file.entries, 'classifier.age': { ...file.entries['classifier.age'], origin: 'native' as const, value: 'Âge!' } } }]]);
    expect(evidenceProblems(broken)).toEqual(['fr classifier.age: native value differs from its native evidence']);
  });
});
