// Record-side catalogue rules (008 contracts/checks.md C8, C9, C13; SC-001, FR-001, FR-002, FR-005):
// pure functions over loaded records, used by records.check.test.ts and the seeded-failure test.
// Every message starts `<tag> <key>:` (or `<tag>:` for a whole-file problem).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderBuild, I18N_DIR } from './build.ts';
import { applyTemplate, fragmentNames, openccTwToCn } from './import.ts';
import { COMBINED, FOLDER_TAGS, NATIVE_MAP, shippedLocaleTags } from './native-map.ts';
import type { RecordFile } from './records.ts';
import { OPENCC_DERIVATION } from './records.ts';

/** C9: native entries equal their evidence; derived entries equal their template over it (SC-001, FR-005). */
export function evidenceProblems(records: ReadonlyMap<string, RecordFile>): string[] {
  const problems: string[] = [];
  for (const [tag, file] of records) {
    for (const [key, entry] of Object.entries(file.entries)) {
      const at = `${tag} ${key}:`;
      if (entry.origin === 'native') {
        if (!entry.native || entry.value !== entry.native.text[0] || entry.native.text.length !== 1) problems.push(`${at} native value differs from its native evidence`);
        continue;
      }
      if (entry.origin !== 'derived' || !entry.native) continue;
      const template = (COMBINED as Readonly<Record<string, string>>)[key];
      let expected: string;
      if (template !== undefined) {
        const names = fragmentNames(template, NATIVE_MAP);
        if (names.join(',') !== entry.native.names.join(',')) {
          problems.push(`${at} derived evidence names ${entry.native.names.join(',')} differ from the template's ${names.join(',')}`);
          continue;
        }
        expected = applyTemplate(template, new Map(names.map((n, i) => [n, entry.native?.text[i] ?? ''])));
      } else {
        expected = entry.native.text[0] ?? '';
      }
      if (entry.derivedFrom === OPENCC_DERIVATION) expected = openccTwToCn(expected);
      if (entry.value !== expected) problems.push(`${at} derived value differs from ${template !== undefined ? 'its template over the native fragments' : 'its conversion'}`);
    }
  }
  return problems;
}

/** C8: the committed generated files equal a fresh build of the records (line endings ignored). */
export function freshnessProblems(repoRoot: string, records: ReadonlyMap<string, RecordFile>): string[] {
  const problems: string[] = [];
  for (const [path, content] of renderBuild(records)) {
    let committed: string;
    try {
      committed = readFileSync(join(repoRoot, ...I18N_DIR, path), 'utf8').replace(/\r\n/g, '\n');
    } catch {
      problems.push(`${path}: missing; run npm run i18n:build`);
      continue;
    }
    if (committed !== content) problems.push(`${path}: out of date; run npm run i18n:build`);
  }
  return problems;
}

/** C13: the records cover exactly the native folders plus zh-Hans; with en they are the shipped tags. */
export function coverageProblems(records: ReadonlyMap<string, RecordFile>, shipped: readonly string[]): string[] {
  const problems: string[] = [];
  const expected = shippedLocaleTags();
  if (JSON.stringify([...shipped]) !== JSON.stringify(expected)) problems.push(`SHIPPED_LOCALE_TAGS ${shipped.join(',')} differ from the folder map + en + zh-Hans ${expected.join(',')}`);
  for (const [folder, tag] of Object.entries(FOLDER_TAGS)) {
    const file = records.get(tag);
    if (!file) problems.push(`${tag}: no record for native folder ${folder}`);
    else if (file.native.folder !== folder) problems.push(`${tag}: record names folder ${String(file.native.folder)}, expected ${folder}`);
  }
  for (const tag of records.keys()) if (!expected.includes(tag)) problems.push(`${tag}: record for a locale that is not shipped`);
  return problems;
}
