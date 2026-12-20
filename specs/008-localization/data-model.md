# Data Model: Localization (008)

Entities from spec § Key Entities, as TypeScript shapes and JSON files. Runtime types live in
`packages/core/src/i18n/`; record and map types in `scripts/i18n/` (never bundled). Decisions are
in [research.md](research.md); APIs in [contracts/](contracts/).

## LocaleDefinition (spec: Locale)

```ts
type LocaleTag = (typeof SHIPPED_LOCALE_TAGS)[number];   // 'en' | 'ar' | 'ar-EG' | … | 'zh-Hans' | 'zh-Hant' (51)
type AppLocale = LocaleTag;                                // 003's 'en' | 'es' widens to all 51

interface LocaleDefinition {
  readonly tag: LocaleTag;
  readonly nativeFolder: string | null;   // 'values-iw' for he; null for en (values) handled separately, zh-Hans (none)
  readonly direction: 'ltr' | 'rtl';      // rtl: ar, ar-EG, fa, he, ur
  readonly parent: LocaleTag | null;      // ar-EG → ar; en-AU/en-GB/en-US → en; others null
  readonly language: string;              // 'ar', 'zh', 'nb', 'fil', 'pcm' … (CLDR number/plural data key)
  readonly genderedForms: boolean;        // computed from the table (§9); en false, es true
}
```

Validation: tags unique; `parent` exists and has no parent; `direction` matches CLDR character order
for the language; `genderedForms === isGenderedTable(table)` (check); every native folder appears
exactly once.

Test-only (src/testing/pseudo-locales.ts, never in production):

```ts
interface PseudoLocaleDefinition {
  readonly tag: 'en-XA' | 'ar-XB';
  readonly direction: 'ltr' | 'rtl';
  readonly formatLocale: 'en' | 'ar';     // numbers and plurals come from this locale
  readonly mode: 'accented' | 'bidi';
}
```

## ResolvedLocalization (runtime state)

What the UI and the live/still pipelines receive; rebuilt when the OS language changes.

```ts
interface Localization {
  readonly tag: string;                   // LocaleTag, or a pseudo tag in test builds
  readonly formatLocale: AppLocale;       // locale for numbers, percents and plurals
  readonly direction: 'ltr' | 'rtl';
  readonly messages: Messages;            // lookup with parent → en fallback, params formatted
  readonly genderedLocale: boolean;       // feeds 003's pipeline option
}
type Messages = (key: MessageKey, params?: Readonly<Record<string, string | number>>) => string;
```

State transitions: `start → resolved` (from preferred list) → on OS change `resolved → resolved'`.
If `direction` changes, the transition goes through one JS reload (research A-12); otherwise the
pipeline's `setLocalization()` swaps text on the next frame, averages kept.

## Catalogue entry (spec: Catalogue entry)

```ts
type MessageKey = AppMessageKey | ImportedKey;  // 003/007 keys + 008's new keys (contracts/strings.md)

interface CatalogueEntryShape {               // derived by the checks from the English value
  readonly key: MessageKey;
  readonly english: string;
  readonly placeholders: ReadonlyMap<string, 'text' | 'number' | 'plural'>;
  readonly plural: boolean;
}
```

English values: `EN_MESSAGES` (en.ts + generated en-results.ts). Every key has one.

## Translation record (spec: Translation value)

File `i18n/locales/<tag>.json` (one per non-English tag; 50 files):

```jsonc
{
  "locale": "ja",
  "native": { "repo": "tombarreras/facebreak", "commit": "21efe0f4…", "folder": "values-ja" },
  "entries": {
    "classifier.age": {
      "value": "年齢",
      "origin": "native",
      "native": { "names": ["classifier_detect_age"], "text": ["年齢"] }
    },
    "result.age.range": {
      "value": "見た目の年齢： {age} 年 ({min} まで {max})",
      "origin": "derived",
      "native": { "names": ["apparent_age", "years", "to"], "text": ["見た目の年齢：", "年", "まで"] },
      "review": "reviewed"
    },
    "premium.restore": { "value": "購入を復元", "origin": "machine", "batch": "2026-12-20-a", "review": "reviewed" },
    "result.ancestry_china": { "value": "China", "origin": "native", "native": { … }, "identicalToEnglish": "proper noun" }
  }
}
```

```ts
type Origin = 'native' | 'derived' | 'machine' | 'human';
interface TranslationRecord {
  readonly value: string;
  readonly origin: Origin;
  readonly native?: { readonly names: readonly string[]; readonly text: readonly string[] };
  readonly derivedFrom?: 'opencc tw→cn';           // zh-Hans conversions (origin 'derived')
  readonly batch?: string;                          // machine/human batches
  readonly review?: 'pending' | 'reviewed';         // required for derived and machine
  readonly identicalToEnglish?: string;             // reason, when value === English on purpose
  readonly fallback?: string;                       // reason; then `value` is absent and lookup falls back
  readonly replacedNative?: { readonly text: readonly string[] };  // native evidence an edit replaced (FR-007)
}
```

Rules:
- `origin: 'native'` ⇒ `native` present and `value === native.text[0]` (SC-001).
- `origin: 'derived'` with `native` ⇒ `value === template(native.text)` (FR-005).
- `origin: 'machine' | 'derived'` ⇒ `review` present; release requires `reviewed`.
- `fallback` ⇔ no `value` (FR-010); allowed reasons are free text, non-empty.
- `value === EN` and no `identicalToEnglish` ⇒ counted in the weak-locale report (FR-026).
- Keys sorted; unknown keys (not in `MESSAGE_KEYS`) fail.

Lifecycle of an entry:

```text
(absent) ──import──▶ native ──re-import, native changed──▶ native (updated, no report)
   │                   │
   │                   └──re-translation/fix──▶ machine|human (replacedNative kept)
   │                                              └──re-import, native changed──▶ conflict (kept, exit 1)
   └──i18n:apply──▶ machine(pending) ──delegated review──▶ machine(reviewed)
zh-Hans: (absent) ──import/opencc──▶ derived(pending) ──review──▶ derived(reviewed) or machine(reviewed)
```

## Import mapping (spec: Import mapping)

`scripts/i18n/native-map.ts`:

```ts
type NativeMapping =
  | { readonly kind: 'key'; readonly key: MessageKey; readonly englishDiffers?: string }   // review note
  | { readonly kind: 'fragment'; readonly usedBy: readonly MessageKey[] }                 // apparent_age, years, to, brought_to_you_by
  | { readonly kind: 'exclude'; readonly reason: 'retired' | 'superseded'; readonly note: string };

const NATIVE_MAP: Readonly<Record<string, NativeMapping>>;   // every translatable native name
const COMBINED: Readonly<Record<MessageKey, string>>;        // key → template over {fragment} and {placeholder}
const FOLDER_TAGS: Readonly<Record<string, LocaleTag>>;      // 'values-in' → 'id', 'values-b+fil' → 'fil', 'values-zh' → 'zh-Hant' …
```

Validation: every translatable name in `values/strings.xml` has a mapping (else the import fails
listing them); every `key` target exists in `MESSAGE_KEYS`; no two names map to the same key; every
`COMBINED` template's fragment names are `fragment` mappings.

## Gendered pair (spec: Gendered pair)

Not a new type: the pair is `result.<base>_masculine` / `result.<base>_feminine` in every table
(45 pairs). `isGenderedTable(table)` decides `genderedForms`. Lookup by 003's
`DisplayContext.form`.

## Generated tables

| File | Content | Generator |
|---|---|---|
| `packages/core/src/i18n/tables/<tag>.ts` | `Partial<MessageTable>` values | `i18n:build` |
| `packages/core/src/i18n/tables/index.ts` | tag → table | `i18n:build` |
| `packages/core/src/i18n/locale-data.ts` | `SHIPPED_LOCALE_TAGS`, `LOCALES` | `i18n:build` |
| `packages/core/src/i18n/cldr-data.ts` | number symbols, percent patterns, digits, plural rules per language | `i18n:cldr` |
| `packages/core/src/i18n/en-results.ts` | imported English display strings (as 003) | `i18n:import` |
| `i18n/glossary.json` | per-locale terms from native strings | `i18n:glossary` |
| `golden/display/locales/<tag>.json` | core-generated display goldens per gendered locale (003 A-6) | `golden:display-locales` |

## Report (FR-026)

`artifacts/i18n-report.json` (gitignored, written by the catalogue check):

```ts
interface I18nReport {
  readonly cldr: string;                         // '49.0.0'
  readonly locales: readonly {
    readonly tag: LocaleTag;
    readonly byOrigin: Readonly<Record<Origin, number>>;
    readonly fallbackMarked: number;
    readonly identicalToEnglishUnmarked: number; // SC-004 for pcm/fil/ha/mt
    readonly pendingReview: number;
  }[];
  readonly native: { readonly imported: number; readonly fragments: number; readonly retired: number; readonly superseded: number; readonly total: 459 };
}
```
