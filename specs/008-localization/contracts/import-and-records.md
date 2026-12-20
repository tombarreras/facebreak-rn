# Contract: Native import, translation records and i18n scripts

Node 24 scripts under `scripts/i18n/`, run with `node <file>.ts` like the other scripts. They read
the native checkout and never write to it. Shapes are in [data-model.md](../data-model.md).

## Commands (`package.json`)

| Script | Command | Writes | Exit codes |
|---|---|---|---|
| `i18n:import` | `node scripts/i18n/import.ts --native <path>` | `en-results.ts`, `i18n/locales/*.json` (native + zh-Hans derived entries), then `i18n:build` | 0 ok; 1 conflicts (everything else written, list printed); 2 unmapped native strings or bad input (nothing written) |
| `i18n:build` | `node scripts/i18n/build.ts` | `packages/core/src/i18n/tables/*.ts`, `locale-data.ts` | 0; 2 when a record is invalid |
| `i18n:cldr` | `node scripts/i18n/build-cldr.ts` | `packages/core/src/i18n/cldr-data.ts` | 0; 2 when a shipped language is missing from CLDR |
| `i18n:apply` | `node scripts/i18n/apply.ts <batch.json>` | merges a batch into the records, then `i18n:build` | 0; 2 when a batch value fails the catalogue rules (placeholders, plurals, glossary brand) |
| `i18n:review` | `node scripts/i18n/review.ts --batch <id> \| --locale <tag> --keys <k,…>` | sets `review: "reviewed"` | 0; 2 unknown batch/keys |
| `i18n:status` | `node scripts/i18n/status.ts [--json]` | stdout (and `artifacts/i18n-report.json` with `--json`) | 0 always (reporting) |
| `i18n:glossary` | `node scripts/i18n/glossary.ts` | `i18n/glossary.json` | 0 |
| `golden:display-locales` | `node scripts/golden/display-locales.ts` | `golden/display/locales/<tag>.json` | 0 |

`i18n:import-display` (003) is removed; `import.ts` imports its tested helpers
(`parseStringsXml`, `decodeAndroidString`, `decodeXmlEntities`), which move to
`scripts/i18n/android-strings.ts` with their tests.

## Folder → tag

`values` → `en` (English evidence only); `values-<ll>` → `ll`; `values-<ll>-r<RR>` → `ll-RR`;
`values-b+<ll>` → `ll`; legacy `in`→`id`, `iw`→`he`, `no`→`nb`; `values-zh` → `zh-Hant`. A folder
the table does not know fails with exit 2 (new native locale ⇒ deliberate change).

## Import algorithm (per research §2)

1. Parse `values/strings.xml`; drop `translatable="false"`; every remaining name must be in
   `NATIVE_MAP`, else exit 2 listing them (FR-004).
2. English: regenerate `en-results.ts` from `key` mappings whose target is an `ImportedKey`
   (unchanged behaviour); assert every `COMBINED` English template equals the hand-written `en.ts`
   value (exit 2 otherwise).
3. For each folder and each mapped name: decode; `key` → candidate `{ value, origin: 'native',
   native: { names: [name], text: [value] } }`; `fragment` → collected for `COMBINED`.
4. `COMBINED`: candidate `{ value: template(fragments), origin: 'derived', native: { names, text },
   review: 'pending' }` (kept `reviewed` if evidence is unchanged).
5. Merge into the existing record: existing origin `native`/`derived`-from-native → replaced by the
   candidate (review reset to `pending` only when the derived text changed); other origins → kept;
   if the stored `native`/`replacedNative` evidence differs from the candidate's, record a conflict.
6. `zh-Hans`: for each `zh-Hant` native/derived candidate, `opencc tw→cn` conversion → origin
   `derived`, `derivedFrom: 'opencc tw→cn'`, `review: 'pending'` unless an existing entry has
   origin `machine`/`human` (kept; conflict if its source changed).
7. Write every record (sorted keys, 2-space JSON, LF, trailing newline); print a summary: imported,
   derived, retired, superseded, conflicts.
8. Run `build`.

Conflict line format (stdout and exit 1):
`CONFLICT <tag> <key>: native was "<old>" now "<new>"; kept "<current>"`.

## Batch format (`i18n:apply`)

```jsonc
{
  "batch": "2026-12-20-a",            // unique id, also recorded in research.md Delegated reviews
  "origin": "machine",                // or "human"
  "entries": { "ja": { "premium.restore": "購入を復元" }, "de": { … } },
  "identicalToEnglish": { "pcm": { "classifier.age": "loanword" } },
  "fallback": { "sw": { "some.key": "awaiting translation after urgent fix (2026-12-21)" } }
}
```

Applying a value over a `native` entry moves the native evidence to `replacedNative` and sets the new
origin (FR-025: such entries leave the SC-001 equality set). Batches are not committed; their effect
is (the records), and the batch id links records to the review log.

## Determinism (SC-003)

No timestamps, no `Map` iteration order dependence, no locale-sensitive sorting (`<`/`>` on UTF-16
code units). The fixture test runs `import` twice into a temp copy and compares bytes.
