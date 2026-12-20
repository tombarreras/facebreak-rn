// Translation records (008 research §1; data-model.md § Translation record): one committed JSON file
// per non-English locale, i18n/locales/<tag>.json, holding each key's value, origin, native evidence,
// review state and marks. The only place a translation is edited; i18n:build turns them into the
// core's runtime tables. Never bundled.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const ORIGINS = ['native', 'derived', 'machine', 'human'] as const;
export type Origin = (typeof ORIGINS)[number];

export const OPENCC_DERIVATION = 'opencc tw→cn';

export interface NativeEvidence {
  readonly names: readonly string[];
  readonly text: readonly string[];
}

export interface TranslationRecord {
  readonly value?: string;
  readonly origin: Origin;
  readonly native?: NativeEvidence;
  readonly derivedFrom?: typeof OPENCC_DERIVATION;
  readonly batch?: string;
  readonly review?: 'pending' | 'reviewed';
  readonly identicalToEnglish?: string;
  readonly fallback?: string;
  readonly replacedNative?: { readonly text: readonly string[] };
}

export interface RecordHeader {
  readonly repo: string;
  readonly commit: string;
  /** The native folder, or null for a locale with no native folder (zh-Hans). */
  readonly folder: string | null;
}

export interface RecordFile {
  readonly locale: string;
  readonly native: RecordHeader;
  readonly entries: Readonly<Record<string, TranslationRecord>>;
}

export const RECORDS_DIR = ['i18n', 'locales'];

/** Field order in a written entry (deterministic output, SC-003). */
const ENTRY_FIELDS = ['value', 'origin', 'native', 'derivedFrom', 'replacedNative', 'batch', 'review', 'identicalToEnglish', 'fallback'] as const;

export class RecordError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(problems.join('\n'));
    this.name = 'RecordError';
    this.problems = problems;
  }
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/** Problems of one record file against data-model.md § Translation record rules; [] when valid. */
export function recordProblems(file: unknown, messageKeys: ReadonlySet<string>, expectedLocale?: string): string[] {
  const problems: string[] = [];
  if (typeof file !== 'object' || file === null) return [`${expectedLocale ?? '?'}: not an object`];
  const f = file as Record<string, unknown>;
  const tag = typeof f.locale === 'string' ? f.locale : (expectedLocale ?? '?');
  if (typeof f.locale !== 'string') problems.push(`${tag}: missing "locale"`);
  if (expectedLocale !== undefined && f.locale !== expectedLocale) problems.push(`${tag}: file name says ${expectedLocale}`);
  const header = f.native as Record<string, unknown> | undefined;
  if (!header || typeof header.repo !== 'string' || typeof header.commit !== 'string' || !(typeof header.folder === 'string' || header.folder === null)) problems.push(`${tag}: bad "native" header`);
  for (const k of Object.keys(f)) if (k !== 'locale' && k !== 'native' && k !== 'entries') problems.push(`${tag}: unknown field "${k}"`);
  const entries = f.entries as Record<string, unknown> | undefined;
  if (typeof entries !== 'object' || entries === null) return [...problems, `${tag}: missing "entries"`];
  const keys = Object.keys(entries);
  const sorted = [...keys].sort(compare);
  if (keys.some((k, i) => k !== sorted[i])) problems.push(`${tag}: entries are not sorted by key`);
  for (const key of keys) {
    const at = `${tag} ${key}:`;
    if (!messageKeys.has(key)) problems.push(`${at} unknown key`);
    const e = entries[key] as Record<string, unknown>;
    if (typeof e !== 'object' || e === null) {
      problems.push(`${at} not an object`);
      continue;
    }
    for (const field of Object.keys(e)) if (!(ENTRY_FIELDS as readonly string[]).includes(field)) problems.push(`${at} unknown field "${field}"`);
    if (!(ORIGINS as readonly unknown[]).includes(e.origin)) problems.push(`${at} bad origin ${JSON.stringify(e.origin)}`);
    const hasValue = e.value !== undefined;
    const hasFallback = e.fallback !== undefined;
    if (hasValue === hasFallback) problems.push(`${at} exactly one of "value" and "fallback" is required`);
    if (hasValue && typeof e.value !== 'string') problems.push(`${at} value is not a string`);
    if (hasFallback && (typeof e.fallback !== 'string' || e.fallback.trim() === '')) problems.push(`${at} fallback needs a non-empty reason`);
    if ((e.origin === 'machine' || e.origin === 'derived') && e.review === undefined) problems.push(`${at} ${String(e.origin)} entry needs "review"`);
    if (e.review !== undefined && e.review !== 'pending' && e.review !== 'reviewed') problems.push(`${at} bad review ${JSON.stringify(e.review)}`);
    if (e.origin === 'native' && e.native === undefined) problems.push(`${at} native entry needs native evidence`);
    if (e.native !== undefined) {
      const n = e.native as Record<string, unknown>;
      if (!isStringArray(n.names) || !isStringArray(n.text) || n.names.length !== n.text.length || n.names.length === 0) problems.push(`${at} bad native evidence`);
    }
    if (e.replacedNative !== undefined && !isStringArray((e.replacedNative as Record<string, unknown>).text)) problems.push(`${at} bad replacedNative`);
    if (e.derivedFrom !== undefined && e.derivedFrom !== OPENCC_DERIVATION) problems.push(`${at} bad derivedFrom`);
    if (e.identicalToEnglish !== undefined && (typeof e.identicalToEnglish !== 'string' || e.identicalToEnglish.trim() === '')) problems.push(`${at} identicalToEnglish needs a reason`);
    if (e.batch !== undefined && typeof e.batch !== 'string') problems.push(`${at} bad batch`);
  }
  return problems;
}

/** Every record file in `dir`, keyed by tag, in tag order. Throws RecordError listing every problem. */
export function loadRecords(dir: string, messageKeys: ReadonlySet<string>): Map<string, RecordFile> {
  const records = new Map<string, RecordFile>();
  if (!existsSync(dir)) return records;
  const problems: string[] = [];
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')).sort(compare)) {
    const tag = name.slice(0, -'.json'.length);
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    } catch (error) {
      problems.push(`${tag}: invalid JSON (${String(error)})`);
      continue;
    }
    const found = recordProblems(parsed, messageKeys, tag);
    if (found.length > 0) problems.push(...found);
    else records.set(tag, parsed as RecordFile);
  }
  if (problems.length > 0) throw new RecordError(problems);
  return records;
}

function orderedEntry(entry: TranslationRecord): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of ENTRY_FIELDS) {
    const value = entry[field];
    if (value === undefined) continue;
    if (field === 'native') {
      const n = value as NativeEvidence;
      out.native = { names: [...n.names], text: [...n.text] };
    } else out[field] = value;
  }
  return out;
}

/** The file text: sorted keys, fixed field order, two-space JSON, LF, trailing newline (SC-003). */
export function renderRecordFile(file: RecordFile): string {
  const entries: Record<string, unknown> = {};
  for (const key of Object.keys(file.entries).sort(compare)) {
    const entry = file.entries[key];
    if (entry) entries[key] = orderedEntry(entry);
  }
  const out = { locale: file.locale, native: { repo: file.native.repo, commit: file.native.commit, folder: file.native.folder }, entries };
  return `${JSON.stringify(out, null, 2)}\n`;
}

export function writeRecordFile(dir: string, file: RecordFile): void {
  writeFileSync(join(dir, `${file.locale}.json`), renderRecordFile(file));
}

/** The values of a record file as a runtime table (fallback-marked entries omitted, FR-010). */
export function tableOf(file: RecordFile): Record<string, string> {
  const table: Record<string, string> = {};
  for (const key of Object.keys(file.entries).sort(compare)) {
    const value = file.entries[key]?.value;
    if (value !== undefined) table[key] = value;
  }
  return table;
}
