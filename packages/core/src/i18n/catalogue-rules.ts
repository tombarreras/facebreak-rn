// The catalogue rules over runtime tables (008 contracts/checks.md C2-C7, C12, C15; FR-011, FR-014,
// FR-015, FR-021, FR-024, FR-030). Pure functions shared by the core catalogue suite
// (catalogue.check.test.ts) and the record-side checks in scripts/i18n/. Every message starts
// `<tag> <key>:` so a failure names the locale and the key. Not exported from the core index: never
// bundled into the app.
import { placeholdersOf, pluralSelectorsOf } from './message-format.ts';
import type { PlaceholderKind } from './message-format.ts';
import { definedCategories, requiredCategories } from './plural.ts';

export const BRAND = 'FaceBreak';

/** Text that looks like a developer error rather than a message (C15, SC-005). */
export const EXCEPTION_LIKE = /Exception|Error:|\bat [\w.$]+\([\w.]*:\d+\)|\bjava\.|\bkotlin\.|\bandroid\.[a-z]/;

function placeholders(message: string): ReadonlyMap<string, PlaceholderKind> | string {
  try {
    return placeholdersOf(message);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** Problems of one value against its English (C3-C7, C15). */
export function valueProblems(tag: string, key: string, english: string, value: string, language: string): string[] {
  const at = `${tag} ${key}:`;
  const problems: string[] = [];
  if (value.trim() === '') return [`${at} empty value`];
  const mine = placeholders(value);
  if (typeof mine === 'string') return [`${at} does not parse (${mine})`];
  const theirs = placeholders(english);
  if (typeof theirs === 'string') return [`${at} English does not parse (${theirs})`];
  const missing = [...theirs.keys()].filter((name) => !mine.has(name));
  const extra = [...mine.keys()].filter((name) => !theirs.has(name));
  if (missing.length > 0 && missing.length === extra.length) {
    missing.forEach((name, i) => problems.push(`${at} renamed placeholder {${name}} to {${extra[i] ?? ''}}`));
  } else {
    for (const name of missing) problems.push(`${at} missing {${name}}`);
    for (const name of extra) problems.push(`${at} extra {${name}}`);
  }
  for (const [name, kind] of theirs) {
    const own = mine.get(name);
    if (own !== undefined && own !== kind && !(own === 'number' && kind === 'text') && !(own === 'text' && kind === 'number')) {
      problems.push(`${at} placeholder {${name}} is ${kind} in English but ${own} here`);
    }
  }
  const required = requiredCategories(language);
  const defined = definedCategories(language);
  for (const [name, selectors] of pluralSelectorsOf(value)) {
    const categories = selectors.filter((s) => !s.startsWith('='));
    for (const category of required) if (!categories.includes(category)) problems.push(`${at} plural {${name}} lacks the "${category}" category ${language} needs`);
    for (const category of categories) if (!(defined as readonly string[]).includes(category)) problems.push(`${at} plural {${name}} has "${category}", which ${language} does not use`);
  }
  if (english.includes(BRAND) && !value.includes(BRAND)) problems.push(`${at} the brand ${BRAND} is missing or altered`);
  if (/face\s*-?\s*break/i.test(value.replace(new RegExp(BRAND, 'g'), ''))) problems.push(`${at} the brand ${BRAND} is altered`);
  if (EXCEPTION_LIKE.test(value) && !EXCEPTION_LIKE.test(english)) problems.push(`${at} contains exception-like text`);
  return problems;
}

/** Problems of one locale's table (C2-C7, C15). */
export function tableProblems(tag: string, table: Readonly<Record<string, string>>, english: Readonly<Record<string, string>>, language: string): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(table)) {
    const value = table[key] ?? '';
    const en = english[key];
    if (en === undefined) {
      problems.push(`${tag} ${key}: extra key`);
      continue;
    }
    problems.push(...valueProblems(tag, key, en, value, language));
  }
  return problems;
}
