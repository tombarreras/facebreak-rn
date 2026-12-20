// `npm run i18n:status [-- --json]` (008 FR-026; data-model.md I18nReport): per locale, entries by
// origin, fallback-marked, unmarked identical-to-English and pending-review counts, the native import
// totals, and the release-rule violations (C1, C10, C11). Always exits 0 (reporting); `--json`
// also writes artifacts/i18n-report.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CLDR_VERSION } from '../../packages/core/src/i18n/cldr-data.ts';
import { EN_MESSAGES } from '../../packages/core/src/i18n/en.ts';
import { messageKeySet } from './build.ts';
import { NATIVE_NAMES_PATH } from './import.ts';
import { NATIVE_MAP } from './native-map.ts';
import type { Origin, RecordFile } from './records.ts';
import { loadRecords, ORIGINS, RECORDS_DIR } from './records.ts';
import { isIdenticalUnmarked, releaseRuleViolations, visibleEnglish } from './release-rules.ts';

export interface LocaleReport {
  readonly tag: string;
  readonly byOrigin: Readonly<Record<Origin, number>>;
  readonly fallbackMarked: number;
  readonly identicalToEnglishUnmarked: number;
  readonly pendingReview: number;
}

export interface NativeTotals {
  readonly imported: number;
  readonly fragments: number;
  readonly retired: number;
  readonly superseded: number;
  readonly total: number;
}

export interface I18nReport {
  readonly cldr: string;
  readonly locales: readonly LocaleReport[];
  readonly native: NativeTotals;
}

export const REPORT_PATH = ['artifacts', 'i18n-report.json'];

/** `english`: per key, the English text(s) a user can see (visibleEnglish); a plain table is the source only. */
export function localeReport(file: RecordFile, english: Readonly<Record<string, string | readonly string[]>>): LocaleReport {
  const byOrigin = Object.fromEntries(ORIGINS.map((o) => [o, 0])) as Record<Origin, number>;
  let fallbackMarked = 0;
  let identicalToEnglishUnmarked = 0;
  let pendingReview = 0;
  for (const [key, entry] of Object.entries(file.entries)) {
    byOrigin[entry.origin] += 1;
    if (entry.fallback !== undefined) fallbackMarked += 1;
    if (entry.review === 'pending') pendingReview += 1;
    if (isIdenticalUnmarked(file.locale, entry, english[key])) identicalToEnglishUnmarked += 1;
  }
  return { tag: file.locale, byOrigin, fallbackMarked, identicalToEnglishUnmarked, pendingReview };
}

export function i18nReport(records: ReadonlyMap<string, RecordFile>, native: NativeTotals, english: Readonly<Record<string, string>> = EN_MESSAGES): I18nReport {
  const visible = visibleEnglish(records, english);
  return { cldr: CLDR_VERSION, locales: [...records.values()].map((f) => localeReport(f, visible)), native };
}

/** The native import totals from i18n/native-names.json (459 translatable names). */
export function nativeTotals(repoRoot: string): NativeTotals {
  const path = join(repoRoot, ...NATIVE_NAMES_PATH);
  if (!existsSync(path)) return { imported: 0, fragments: 0, retired: 0, superseded: 0, total: 0 };
  const names = (JSON.parse(readFileSync(path, 'utf8')) as { names?: readonly string[] }).names ?? [];
  const kinds = names.map((n) => NATIVE_MAP[n]);
  return {
    imported: kinds.filter((m) => m?.kind === 'key').length,
    fragments: kinds.filter((m) => m?.kind === 'fragment').length,
    retired: kinds.filter((m) => m?.kind === 'exclude' && m.reason === 'retired').length,
    superseded: kinds.filter((m) => m?.kind === 'exclude' && m.reason === 'superseded').length,
    total: names.length,
  };
}

export function renderStatus(report: I18nReport, violations: readonly string[]): string {
  const lines = [`CLDR ${report.cldr}; native ${String(report.native.total)} names: ${String(report.native.imported)} imported, ${String(report.native.fragments)} fragments, ${String(report.native.retired)} retired, ${String(report.native.superseded)} superseded`];
  lines.push('tag       native derived machine human fallback unmarked pending');
  for (const l of report.locales) {
    lines.push(
      [l.tag.padEnd(9), String(l.byOrigin.native).padStart(6), String(l.byOrigin.derived).padStart(7), String(l.byOrigin.machine).padStart(7), String(l.byOrigin.human).padStart(5), String(l.fallbackMarked).padStart(8), String(l.identicalToEnglishUnmarked).padStart(8), String(l.pendingReview).padStart(7)].join(' '),
    );
  }
  lines.push(violations.length === 0 ? 'release rules C1, C10, C11: pass' : `release rules C1, C10, C11: ${String(violations.length)} violation(s)`);
  const shown = violations.slice(0, 40);
  lines.push(...shown.map((v) => `  ${v}`));
  if (violations.length > shown.length) lines.push(`  … and ${String(violations.length - shown.length)} more`);
  return `${lines.join('\n')}\n`;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const records = loadRecords(join(repoRoot, ...RECORDS_DIR), messageKeySet());
  const report = i18nReport(records, nativeTotals(repoRoot));
  const violations = releaseRuleViolations(records, EN_MESSAGES);
  if (process.argv.includes('--json')) {
    const path = join(repoRoot, ...REPORT_PATH);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
  }
  process.stdout.write(renderStatus(report, violations));
}
