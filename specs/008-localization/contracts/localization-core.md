# Contract: Localization core (`@facebreak/core` i18n)

Platform-free (Principle II, FR-035). No `Intl`, no React Native, no `fs`. Every module has Jest tests.
Replaces 002 contracts/catalogue.md § Messages and extends 003 contracts/strings.md.

## Modules (`packages/core/src/i18n/`)

| Module | Status | Exports |
|---|---|---|
| `messages.ts` | changed | `APP_MESSAGE_KEYS` (+ 008 keys, [strings.md](strings.md)), `MessageKey`, `MessageTable`, `Messages` (now with params), `createMessages` |
| `en.ts`, `en-results.ts` | changed / regenerated | English values (A-6) |
| `es-results.ts` | removed | folded into `i18n/locales/es.json` → `tables/es.ts` |
| `tables/<tag>.ts`, `tables/index.ts` | new, generated | `TABLES: Readonly<Record<LocaleTag, Partial<MessageTable>>>` |
| `locale-data.ts` | new, generated | `SHIPPED_LOCALE_TAGS`, `LocaleTag`, `LOCALES: Readonly<Record<LocaleTag, LocaleDefinition>>` |
| `cldr-data.ts` | new, generated | `CLDR_VERSION`, `NUMBER_DATA`, `PLURAL_RULES` |
| `locales.ts` | changed | `resolveLocale`, `normalizeTag`, `messagesFor`, `localizationFor`, `isGenderedTable`, `isGenderedLocale` |
| `message-format.ts` | new | `parseMessage`, `formatMessage`, `placeholdersOf` |
| `plural.ts` | new | `pluralCategory(language, n)`, `requiredCategories(language)` |
| `number.ts` | new | `formatNumber`, `parseLocalizedNumber`, `localizeDigits`, `decimalSymbol` |
| `percent.ts` | changed | `roundPercentHalfEven` (unchanged), `formatPercent` (table-driven) |
| `pseudo.ts` | new | `pseudoLocalize(text, mode)` (tags live only in `src/testing/`) |
| `ios-locale-strings.ts` | new | `iosLocaleStrings()`: tag → `{ CFBundleDisplayName: 'FaceBreak', NSCameraUsageDescription }` for app.config.ts |
| `bidi.ts` | new | `isolate(text, direction)` (FSI…PDI), `FIRST_STRONG_ISOLATE`, `POP_DIRECTIONAL_ISOLATE` |

`AppLocale` becomes `LocaleTag` (51 tags). Code that switched on `'en' | 'es'` keeps compiling; the
launch-argument parser and tests widen.

## Signatures

```ts
/** Picks the app language (FR-008). `preferred` is the OS list, per-app language first. */
export function resolveLocale(preferred: readonly string[], platform: 'ios' | 'android'): LocaleTag;

/** 'in-ID' → 'id-ID', 'iw' → 'he', 'no' → 'nb', 'tl' → 'fil', 'zh-TW' → 'zh-Hant-TW', 'zh_CN' → 'zh-Hans-CN'. */
export function normalizeTag(tag: string, platform: 'ios' | 'android'): string;

/** Lookup: table → parent table → English; params formatted in `formatLocale` (FR-009). */
export function messagesFor(tag: LocaleTag, overrides?: { table?: Partial<MessageTable>; formatLocale?: LocaleTag; direction?: 'ltr' | 'rtl' }): Messages;

/** Everything the UI needs for one language. Pseudo-locales pass their own table and direction. */
export function localizationFor(tag: LocaleTag): Localization;
export function localizationFor(definition: { tag: string; table: Partial<MessageTable>; formatLocale: LocaleTag; direction: 'ltr' | 'rtl' }): Localization;

export function formatMessage(message: string, params: Readonly<Record<string, string | number>>, locale: LocaleTag, direction: 'ltr' | 'rtl'): string;
export function placeholdersOf(message: string): ReadonlyMap<string, 'text' | 'number' | 'plural'>; // throws MessageSyntaxError

export function pluralCategory(language: string, n: number): 'zero' | 'one' | 'two' | 'few' | 'many' | 'other'; // integers only
export function requiredCategories(language: string): readonly string[];

export function formatNumber(n: number, locale: LocaleTag, options?: { maxFractionDigits?: number }): string;
export function formatPercent(value: number, locale: LocaleTag): string; // 003 algorithm, CLDR pattern + digits
export function decimalSymbol(locale: LocaleTag): string;
/** Accepts Latin, Arabic-Indic (U+0660–0669) and Extended (U+06F0–06F9) digits, '.', and the locale decimal symbol (A-11). */
export function parseLocalizedNumber(text: string, locale: LocaleTag): number | null;

export function pseudoLocalize(text: string, mode: 'accented' | 'bidi'): string;
```

## Behaviour

- **Params**: `{name}` takes `params[name]`; a number goes through `formatNumber` (locale digits); a
  string is inserted as is, wrapped in FSI…PDI when `direction === 'rtl'` and the string's first
  strong character is left-to-right (FR-018). A missing param throws in tests
  (`MessageParamError`) and renders the placeholder text unchanged in production builds (never
  crashes).
- **Plural**: `{n, plural, =1 {…} one {…} other {…}}` selects exact match, then
  `pluralCategory(language, n)`, then `other`; `#` → `formatNumber(n)`.
- **Fallback**: `ar-EG` → `ar` → `en`; `en-GB` → `en`. A value marked `fallback` is simply absent from
  the generated table. A key in no table returns the key (only reachable if `en.ts` lacks it, which the
  type forbids).
- **Matching** (examples, all Jest vectors): `['eu-ES','es-ES']` → `es`; `['es-MX']` → `es`;
  `['ar-SA']` → `ar`; `['ar-EG']` → `ar-EG`; `['de-CH']` → `de`; `['xx']` → `en`; `['in-ID']` → `id`;
  `['he-IL']` → `he`; `['nb-NO']` and `['no']` → `nb`; `['fil-PH']` → `fil`; `['pcm-NG']` → `pcm`;
  `['zh-Hans-CN']`, `['zh-CN']`, `['zh-SG']` → `zh-Hans`; `['zh-Hant-TW']`, `['zh-TW']`, `['zh-HK']`,
  `['zh-MO']` → `zh-Hant`; `['zh']` → `zh-Hans` (ios), `zh-Hant` (android); `[]` → `en`;
  `['en-IN']` → `en`; `['en-GB']` → `en-GB`; `['pt-BR']` → `pt`; `['sr-Latn']` → `sr`.
- **Numbers**: integer grouping per CLDR pattern (`#,##0`, `#,##,##0`), minimum grouping digits
  honoured; fraction digits only when asked; digits from the default numbering system.
- **Percent**: `formatPercent(0.45, 'fr')` → `45 %` (U+202F); `('ar')` → Arabic-Indic digits with
  CLDR's Arabic percent sign; `('en')`/`('es')` unchanged from 003 (checked against the display goldens).
- **Gender**: `isGenderedLocale(tag)` reads `LOCALES[tag].genderedForms`, which the build computed
  with `isGenderedTable` (003 FR-037 rule).
- **Pseudo**: see research §10. `pseudoLocalize` is idempotent-safe (never applied twice by
  callers), preserves `{…}` placeholders and plural syntax, and the result parses with the same
  placeholders as the input (checked over every English value).

## Consumers changed

| Consumer | Change |
|---|---|
| `classifiers/rules/age.ts` | `messages('result.age.single' / 'result.age.range', { age, min, max })` |
| `classifiers/picker.ts` | `messages('picker.premiumLabel', { name })` |
| `live/pipeline.ts`, `still/classify.ts` | accessibility text via `a11y.result` / `a11y.lineSeparator`; `setLocalization(l: Localization)` on `LivePipeline` (next frame uses it; averages kept) |
| `share/snapshot.ts` | `direction` from the `Localization`; header template from `share.header` (derived per locale) |
| `settings/` | values via `formatNumber`; `settings.analysisTime.value` plural; parser uses `parseLocalizedNumber` |
| `classifiers/rules/common.ts` | `percent()` unchanged API; digits now locale-driven |
| `golden/display-cases.ts` | locale parameter widened to `LocaleTag` (003 A-6 goldens) |
