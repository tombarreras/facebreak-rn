// The release rules C1, C10 and C11 of contracts/checks.md (008 FR-010, FR-023, FR-025, FR-026,
// SC-002, SC-004) as pure functions over the records. They gate production locale resolution: until
// they report nothing on the real records, production stays on English (research A-22, A-26), so no
// gate-run test asserts them on the real records before T085; `npm run i18n:status` prints them.
import { LOCALES } from '../../packages/core/src/i18n/locale-data.ts';
import type { RecordFile, TranslationRecord } from './records.ts';

/** Locales whose native text is weak (FR-025): named in the C11 message. */
export const WEAK_LOCALES: readonly string[] = ['pcm', 'fil', 'ha', 'mt'];

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Whether a regional child inherits the key from its parent by design (new keys in en-*, ar-EG). */
function inheritsFromParent(tag: string, key: string, records: ReadonlyMap<string, RecordFile>): boolean {
  const parent = LOCALES[tag as keyof typeof LOCALES]?.parent;
  if (parent === undefined || parent === null) return false;
  if (parent === 'en') return true;
  const entry = records.get(parent)?.entries[key];
  return entry?.value !== undefined || entry?.fallback !== undefined;
}

/** An entry equal to English that no `identicalToEnglish` reason explains (C11, SC-004). */
export function isIdenticalUnmarked(tag: string, entry: TranslationRecord | undefined, english: string | undefined): boolean {
  if (tag === 'en' || tag.startsWith('en-')) return false;
  if (entry?.value === undefined || english === undefined) return false;
  if (!/\p{L}/u.test(english)) return false;
  return entry.value === english && entry.identicalToEnglish === undefined;
}

/** C1: missing values; C10: unreviewed machine/derived entries; C11: unmarked identical-to-English values. */
export function releaseRuleViolations(records: ReadonlyMap<string, RecordFile>, english: Readonly<Record<string, string>>): string[] {
  const problems: string[] = [];
  const keys = Object.keys(english).sort(compare);
  const unmarked = new Map<string, number>();
  for (const tag of [...records.keys()].sort(compare)) {
    const file = records.get(tag);
    if (!file) continue;
    for (const key of keys) {
      const entry = file.entries[key];
      if (entry?.value === undefined && entry?.fallback === undefined && !inheritsFromParent(tag, key, records)) problems.push(`${tag} ${key}: missing (C1)`);
      if (entry && (entry.origin === 'machine' || entry.origin === 'derived') && entry.review !== 'reviewed') problems.push(`${tag} ${key}: ${entry.origin} entry not reviewed (C10)`);
      if (isIdenticalUnmarked(tag, entry, english[key])) {
        problems.push(`${tag} ${key}: identical to English and not marked (C11)`);
        unmarked.set(tag, (unmarked.get(tag) ?? 0) + 1);
      }
    }
  }
  const weak = WEAK_LOCALES.filter((t) => (unmarked.get(t) ?? 0) > 0);
  if (weak.length > 0) problems.push(`C11: weak locales with unmarked identical-to-English values: ${weak.map((t) => `${t} ${String(unmarked.get(t))}`).join(', ')}`);
  return problems;
}
