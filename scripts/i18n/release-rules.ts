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

/** Whether the locale is an English one (its values are the English the user sees, never C11). */
const isEnglishTag = (tag: string): boolean => tag === 'en' || tag.startsWith('en-');

/**
 * Per key, every English text a user can see: the rewrite's English source plus the values shipped
 * in the English locale records (en-US, en-GB, en-AU keep some native English wording, for example
 * "Select Image From Gallery"). A weak-locale value equal to any of them is untranslated English
 * (C11, SC-004: the 408/130/53/32 baseline was measured against the native English).
 */
export function visibleEnglish(records: ReadonlyMap<string, RecordFile>, english: Readonly<Record<string, string>>): Record<string, readonly string[]> {
  const out: Record<string, string[]> = {};
  for (const [key, text] of Object.entries(english)) out[key] = [text];
  for (const tag of [...records.keys()].sort(compare)) {
    if (!isEnglishTag(tag)) continue;
    for (const [key, entry] of Object.entries(records.get(tag)?.entries ?? {})) {
      const known = out[key];
      if (known && entry.value !== undefined && !known.includes(entry.value)) known.push(entry.value);
    }
  }
  return out;
}

/** An entry equal to an English text the user sees that no `identicalToEnglish` reason explains (C11, SC-004). */
export function isIdenticalUnmarked(tag: string, entry: TranslationRecord | undefined, english: string | readonly string[] | undefined): boolean {
  if (isEnglishTag(tag)) return false;
  if (entry?.value === undefined || english === undefined || entry.identicalToEnglish !== undefined) return false;
  const value = entry.value;
  const texts: readonly string[] = typeof english === 'string' ? [english] : english;
  return texts.some((text) => /\p{L}/u.test(text) && value === text);
}

/** C1: missing values; C10: unreviewed machine/derived entries; C11: unmarked identical-to-English values. */
export function releaseRuleViolations(records: ReadonlyMap<string, RecordFile>, english: Readonly<Record<string, string>>): string[] {
  const problems: string[] = [];
  const keys = Object.keys(english).sort(compare);
  const unmarked = new Map<string, number>();
  const visible = visibleEnglish(records, english);
  for (const tag of [...records.keys()].sort(compare)) {
    const file = records.get(tag);
    if (!file) continue;
    for (const key of keys) {
      const entry = file.entries[key];
      if (entry?.value === undefined && entry?.fallback === undefined && !inheritsFromParent(tag, key, records)) problems.push(`${tag} ${key}: missing (C1)`);
      if (entry && (entry.origin === 'machine' || entry.origin === 'derived') && entry.review !== 'reviewed') problems.push(`${tag} ${key}: ${entry.origin} entry not reviewed (C10)`);
      if (isIdenticalUnmarked(tag, entry, visible[key])) {
        problems.push(`${tag} ${key}: identical to English and not marked (C11)`);
        unmarked.set(tag, (unmarked.get(tag) ?? 0) + 1);
      }
    }
  }
  const weak = WEAK_LOCALES.filter((t) => (unmarked.get(t) ?? 0) > 0);
  if (weak.length > 0) problems.push(`C11: weak locales with unmarked identical-to-English values: ${weak.map((t) => `${t} ${String(unmarked.get(t))}`).join(', ')}`);
  return problems;
}
