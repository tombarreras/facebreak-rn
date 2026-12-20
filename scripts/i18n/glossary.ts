// `npm run i18n:glossary` (008 contracts/strings.md § Translation rules; FR-023): i18n/glossary.json,
// the terms every translation batch uses verbatim, per locale: the eleven classifier names as the
// native app shows them, and Premium, Free, Settings, Share, Live Video and Photo Analysis from the
// locale's native strings (or its records), plus the rule that FaceBreak is never translated.
// Deterministic: sorted tags and terms, no timestamps.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseStringResources } from './android-strings.ts';
import { messageKeySet } from './build.ts';
import type { RecordFile } from './records.ts';
import { loadRecords, RECORDS_DIR } from './records.ts';

export const GLOSSARY_PATH = ['i18n', 'glossary.json'];

/** A glossary term: the message key and the native resource names that carry it (first found wins). */
interface TermSource {
  readonly key?: string;
  readonly native?: readonly string[];
}

const CLASSIFIERS = ['age', 'ancestry', 'character', 'character-flaws', 'emotions', 'eye-color', 'face-shape', 'gender', 'hair-color', 'hair-style', 'physical-features'];

export const GLOSSARY_TERMS: Readonly<Record<string, TermSource>> = {
  ...Object.fromEntries(CLASSIFIERS.map((id) => [`classifier.${id}`, { key: `classifier.${id}` }])),
  Free: { native: ['premium_status_you_are_using_the_free_version'], key: 'premium.status.free' },
  'Live Video': { native: ['live_video'] },
  'Photo Analysis': { native: ['name_still_image_activity'] },
  Premium: { native: ['purchase_premium_button_text'], key: 'premium.purchase' },
  Settings: { key: 'settings.title', native: ['menu_item_settings'] },
  Share: { key: 'bar.share', native: ['share_results'] },
};

export const BRAND_RULE = 'FaceBreak is never translated or transliterated (FR-011)';

export interface Glossary {
  readonly brand: string;
  readonly locales: Readonly<Record<string, Readonly<Record<string, string | null>>>>;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The native strings of a record's folder, when the native checkout is available. */
function nativeStrings(file: RecordFile): ReadonlyMap<string, string> {
  const folder = file.native.folder;
  if (folder === null) return new Map();
  const path = join(file.native.repo, 'app', 'src', 'main', 'res', folder, 'strings.xml');
  if (!existsSync(path)) return new Map();
  return new Map(parseStringResources(readFileSync(path, 'utf8')).map((r) => [r.name, r.text]));
}

/** The glossary for the records; `native` gives each locale's native strings (default: the checkout). */
export function buildGlossary(records: ReadonlyMap<string, RecordFile>, native: (file: RecordFile) => ReadonlyMap<string, string> = nativeStrings): Glossary {
  const locales: Record<string, Record<string, string | null>> = {};
  for (const tag of [...records.keys()].sort(compare)) {
    const file = records.get(tag);
    if (!file) continue;
    const strings = native(file);
    const terms: Record<string, string | null> = {};
    for (const term of Object.keys(GLOSSARY_TERMS).sort(compare)) {
      const source = GLOSSARY_TERMS[term] ?? {};
      const fromNative = source.native?.map((n) => strings.get(n)).find((t) => t !== undefined);
      const fromRecord = source.key !== undefined ? file.entries[source.key]?.value : undefined;
      terms[term] = fromNative ?? fromRecord ?? null;
    }
    locales[tag] = terms;
  }
  return { brand: BRAND_RULE, locales };
}

export function renderGlossary(glossary: Glossary): string {
  return `${JSON.stringify(glossary, null, 2)}\n`;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const records = loadRecords(join(repoRoot, ...RECORDS_DIR), messageKeySet());
  writeFileSync(join(repoRoot, ...GLOSSARY_PATH), renderGlossary(buildGlossary(records)));
  console.log(`i18n:glossary: wrote ${GLOSSARY_PATH.join('/')} for ${String(records.size)} locales`);
}
