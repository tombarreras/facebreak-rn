// `npm run i18n:review -- --batch <id>` or `-- --locale <tag> --keys <k1,k2>` (008 contracts/
// import-and-records.md; FR-023): marks machine, derived or human entries `review: "reviewed"` once
// the delegated review is logged in research.md § Delegated reviews. Unknown batch, locale or key →
// exit 2, nothing written.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { build, messageKeySet } from './build.ts';
import type { RecordFile } from './records.ts';
import { loadRecords, RECORDS_DIR, RecordError, writeRecordFile } from './records.ts';

export type ReviewSelection = { readonly batch: string } | { readonly locale: string; readonly keys: readonly string[] };

export class ReviewError extends Error {}

/** The records with the selected entries reviewed; throws ReviewError when the selection matches nothing. */
export function markReviewed(records: ReadonlyMap<string, RecordFile>, selection: ReviewSelection): Map<string, RecordFile> {
  const out = new Map(records);
  let count = 0;
  if ('batch' in selection) {
    for (const [tag, file] of records) {
      const entries = { ...file.entries };
      let changed = false;
      for (const [key, entry] of Object.entries(file.entries)) {
        if (entry.batch !== selection.batch) continue;
        count += 1;
        if (entry.review !== 'reviewed') {
          entries[key] = { ...entry, review: 'reviewed' };
          changed = true;
        }
      }
      if (changed) out.set(tag, { ...file, entries });
    }
    if (count === 0) throw new ReviewError(`unknown batch ${selection.batch}`);
    return out;
  }
  const file = records.get(selection.locale);
  if (!file) throw new ReviewError(`unknown locale ${selection.locale}`);
  const unknown = selection.keys.filter((k) => file.entries[k] === undefined);
  if (unknown.length > 0 || selection.keys.length === 0) throw new ReviewError(`${selection.locale}: unknown keys ${unknown.join(', ')}`);
  const entries = { ...file.entries };
  for (const key of selection.keys) {
    const entry = entries[key];
    if (entry && entry.origin !== 'native') entries[key] = { ...entry, review: 'reviewed' };
  }
  out.set(selection.locale, { ...file, entries });
  return out;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { batch: { type: 'string' }, locale: { type: 'string' }, keys: { type: 'string' } } });
  const selection: ReviewSelection | null =
    values.batch !== undefined ? { batch: values.batch } : values.locale !== undefined && values.keys !== undefined ? { locale: values.locale, keys: values.keys.split(',').map((k) => k.trim()).filter((k) => k !== '') } : null;
  if (!selection) {
    console.error('usage: npm run i18n:review -- --batch <id> | --locale <tag> --keys <k1,k2>');
    process.exit(2);
  }
  try {
    const dir = join(repoRoot, ...RECORDS_DIR);
    const records = loadRecords(dir, messageKeySet());
    const next = markReviewed(records, selection);
    for (const [tag, file] of next) if (file !== records.get(tag)) writeRecordFile(dir, file);
    build(repoRoot);
    console.log('i18n:review: done');
  } catch (error) {
    if (error instanceof ReviewError || error instanceof RecordError) {
      console.error(`i18n:review: ${error.message}`);
      process.exit(2);
    }
    throw error;
  }
}
