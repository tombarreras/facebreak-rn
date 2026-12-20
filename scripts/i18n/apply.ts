// `npm run i18n:apply -- <batch.json>` (008 contracts/import-and-records.md § Batch format; FR-023,
// FR-025): merges a reviewed-later translation batch into i18n/locales/<tag>.json, then rebuilds the
// tables. Each value is checked against the catalogue rules (placeholders, plural categories, the
// FaceBreak brand) first; one failing value rejects the whole batch and nothing is written (exit 2).
// A value applied over a native entry keeps the native text as `replacedNative` (FR-025).
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { EN_MESSAGES } from '../../packages/core/src/i18n/en.ts';
import { valueProblems } from '../../packages/core/src/i18n/catalogue-rules.ts';
import { build, languageOf, messageKeySet } from './build.ts';
import type { RecordFile, TranslationRecord } from './records.ts';
import { loadRecords, RECORDS_DIR, RecordError, writeRecordFile } from './records.ts';

export interface Batch {
  readonly batch: string;
  readonly origin: 'machine' | 'human';
  readonly entries?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly identicalToEnglish?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly fallback?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

export class BatchError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(problems.join('\n'));
    this.name = 'BatchError';
    this.problems = problems;
  }
}

/** Problems of the batch's shape; [] when it can be applied. */
export function batchShapeProblems(batch: unknown): string[] {
  if (typeof batch !== 'object' || batch === null) return ['batch: not an object'];
  const b = batch as Record<string, unknown>;
  const problems: string[] = [];
  if (typeof b.batch !== 'string' || b.batch.trim() === '') problems.push('batch: missing "batch" id');
  if (b.origin !== 'machine' && b.origin !== 'human') problems.push('batch: origin must be machine or human');
  for (const section of ['entries', 'identicalToEnglish', 'fallback'] as const) {
    const value = b[section];
    if (value === undefined) continue;
    if (typeof value !== 'object' || value === null) {
      problems.push(`batch: ${section} is not an object`);
      continue;
    }
    for (const [tag, keys] of Object.entries(value)) {
      if (typeof keys !== 'object' || keys === null) problems.push(`batch: ${section}.${tag} is not an object`);
      else for (const [key, text] of Object.entries(keys as Record<string, unknown>)) if (typeof text !== 'string' || text.trim() === '') problems.push(`batch: ${section}.${tag}.${key} must be a non-empty string`);
    }
  }
  return problems;
}

/**
 * The records after the batch: `entries` set the value with the batch's origin, `batch` id and
 * `review: pending`; `identicalToEnglish` marks a value equal to English with its reason;
 * `fallback` removes the value and records why English is shown (FR-010).
 */
/** The native evidence a new value replaces: a native or derived entry's own native text, else what it already replaced (FR-025). */
function replacedEvidence(old: TranslationRecord | undefined): { readonly text: readonly string[] } | undefined {
  return (old?.origin === 'native' || old?.origin === 'derived') && old.native ? { text: old.native.text } : old?.replacedNative;
}

export function applyBatch(records: ReadonlyMap<string, RecordFile>, batch: Batch, english: Readonly<Record<string, string>> = EN_MESSAGES): Map<string, RecordFile> {
  const problems: string[] = [];
  const out = new Map(records);
  const touch = (tag: string, key: string, change: (old: TranslationRecord | undefined) => TranslationRecord | undefined) => {
    const file = out.get(tag);
    if (!file) {
      problems.push(`${tag} ${key}: no record file for this locale`);
      return;
    }
    if (!(key in english)) {
      problems.push(`${tag} ${key}: unknown key`);
      return;
    }
    const next = change(file.entries[key]);
    if (next === undefined) return;
    out.set(tag, { ...file, entries: { ...file.entries, [key]: next } });
  };
  for (const [tag, keys] of Object.entries(batch.entries ?? {})) {
    for (const [key, value] of Object.entries(keys)) {
      const found = valueProblems(tag, key, english[key] ?? '', value, languageOf(tag));
      if (found.length > 0) {
        problems.push(...found);
        continue;
      }
      touch(tag, key, (old) => {
        const replaced = replacedEvidence(old);
        return {
          value,
          origin: batch.origin,
          ...(replaced ? { replacedNative: replaced } : {}),
          batch: batch.batch,
          review: 'pending',
          ...(value === english[key] && old?.identicalToEnglish ? { identicalToEnglish: old.identicalToEnglish } : {}),
        };
      });
    }
  }
  for (const [tag, keys] of Object.entries(batch.identicalToEnglish ?? {})) {
    for (const [key, reason] of Object.entries(keys)) {
      touch(tag, key, (old) => {
        const value = old?.value ?? english[key];
        if (value !== english[key]) {
          problems.push(`${tag} ${key}: identicalToEnglish, but the value differs from English`);
          return undefined;
        }
        const base: TranslationRecord = old ?? { origin: batch.origin, batch: batch.batch, review: 'pending' };
        return { ...base, value, identicalToEnglish: reason };
      });
    }
  }
  for (const [tag, keys] of Object.entries(batch.fallback ?? {})) {
    for (const [key, reason] of Object.entries(keys)) {
      touch(tag, key, (old) => {
        const replaced = replacedEvidence(old);
        return { origin: batch.origin, ...(replaced ? { replacedNative: replaced } : {}), batch: batch.batch, review: 'pending', fallback: reason };
      });
    }
  }
  if (problems.length > 0) throw new BatchError(problems);
  return out;
}

/** Applies a batch file to the repository's records and rebuilds the tables; the changed tags. */
export function applyBatchFile(repoRoot: string, batchPath: string): string[] {
  const parsed = JSON.parse(readFileSync(batchPath, 'utf8')) as unknown;
  const shape = batchShapeProblems(parsed);
  if (shape.length > 0) throw new BatchError(shape);
  const dir = join(repoRoot, ...RECORDS_DIR);
  const records = loadRecords(dir, messageKeySet());
  const next = applyBatch(records, parsed as Batch);
  const changed = [...next.keys()].filter((tag) => next.get(tag) !== records.get(tag));
  for (const tag of changed) {
    const file = next.get(tag);
    if (file) writeRecordFile(dir, file);
  }
  build(repoRoot);
  return changed;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const batchPath = process.argv[2];
  if (!batchPath) {
    console.error('usage: npm run i18n:apply -- <batch.json>');
    process.exit(2);
  }
  try {
    const changed = applyBatchFile(repoRoot, resolve(batchPath));
    console.log(`i18n:apply: updated ${changed.length} locale(s): ${changed.join(', ')}`);
  } catch (error) {
    if (error instanceof BatchError || error instanceof RecordError) {
      console.error(`i18n:apply: nothing written\n${error.message}`);
      process.exit(2);
    }
    throw error;
  }
}
