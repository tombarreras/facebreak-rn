# Research: Localization (008)

Phase 0 of [plan.md](plan.md). Sections §1–§12 record the technical decisions (Decision / Rationale /
Alternatives). "Assumptions" lists every non-obvious decision taken unattended (constitution v1.3.0
"Autopilot"); A-1 to A-5 come from `/speckit-clarify`, A-6 onwards from `/speckit-plan`.
"Delegated reviews" is filled in during implementation.

Native source of truth: `tombarreras/facebreak` at `21efe0f45afa878795f22548e16281d52fdecea7` (the
commit 003's `en-results.ts` was imported from), `app/src/main/res/values*/strings.xml`, 467 default
strings of which 459 are translatable, 49 locale folders.

## 1. Catalogue storage: translation records plus generated runtime tables

**Decision**:
- **English source** stays where the feature specs already own it: `packages/core/src/i18n/en.ts`
  (the app's own keys, hand-written, each feature's English wording) and the generated
  `en-results.ts` (the imported display strings). 008 does not move English.
- **Every other locale** has one committed record file, `i18n/locales/<tag>.json`, holding for each
  key its value, its origin (`native`, `machine`, `human`, `derived`), the native evidence (native
  resource names and text) for native entries, review state and optional marks (`fallback` with a
  reason, `identicalToEnglish` with a reason). These files are the only place a translation is edited.
- `npm run i18n:build` turns the records into **runtime tables**,
  `packages/core/src/i18n/tables/<tag>.ts` (`Partial<MessageTable>`, values only, sorted keys,
  "generated, do not edit" header), plus `tables/index.ts` mapping tag → table. A Jest check rebuilds
  them in memory and fails if a committed table differs (same pattern as 001's generated fixture map).
- `es-results.ts` and the hand-kept `ES_SETTINGS` in `locales.ts` are folded into `i18n/locales/es.json`
  by the first import (their values are native imports, so origin `native`), then deleted.

**Rationale**: metadata (origin, native text, review) is needed by checks and re-imports but must not
ship in the app bundle; values must be typed against `MessageKey` so a misspelt key fails `tsc`. JSON
records diff cleanly and are easy for a script or agent to edit; generated TS keeps the runtime typed.
Bundling all 51 tables is about 2 MB of text, comparable to 007's licence list, and avoids dynamic
loading that Metro cannot do without async chunks.

**Alternatives considered**: one TS file per locale with metadata inline (bloats the bundle, awkward
to edit by script); i18next/`react-intl` resource JSON loaded at runtime (needs `Intl` or polyfills,
brings a runtime library the core cannot use without React, see §4); platform resource files
(`strings.xml`/`.strings`) (two copies, no shared core lookup, Principle II).

## 2. Import from the native resources (FR-003 to FR-007)

**Decision**: `npm run i18n:import -- --native <facebreak checkout>` (`scripts/i18n/import.ts`)
supersedes 003's `i18n:import-display` and reuses its tested parser (`parseStringsXml`,
`decodeAndroidString`: aapt whitespace and quote rules, `\'` `\"` `\n` `\@` `\uXXXX`, entities,
comments dropped, markup rejected). It:
1. reads `values/strings.xml`, drops `translatable="false"` entries, and classifies every remaining
   name through the committed, reviewed **native map** `scripts/i18n/native-map.ts`:
   - `key`: the native string is the catalogue value of a key (most `result.*`, `classifier.*`,
     settings labels, colours, sizes);
   - `combined`: the native string is a fragment of a placeholder message (§3);
   - `exclude: 'retired'`: ads, consent/GDPR, analytics, personalized ads, usage data (FR-004);
   - `exclude: 'superseded'`: a native surface the rewrite replaced with new, separately reviewed
     English, naming the replacing key or spec (A-7);
   any name the map does not cover fails the import with the list (FR-004: nothing dropped silently);
2. regenerates `en-results.ts` exactly as today (byte-identical output for unchanged input);
3. for each of the 49 folders maps the folder to its tag (§5), decodes every mapped string, and merges
   it into `i18n/locales/<tag>.json`:
   - entry absent, or origin still `native` → written with origin `native` and its native evidence;
   - origin not `native` (re-translated, fixed, human) → kept; if the native evidence changed, a
     conflict (locale, key, old native text, new native text, current value) is listed and the import
     exits 1 after writing everything else (FR-007, A-3);
4. writes records with sorted keys, two-space JSON and a trailing newline, so a second run on
   unchanged input changes nothing (SC-003);
5. runs `i18n:build`.

The native commit is written into each record file's header field, never a timestamp.

**Rationale**: one importer for all locales keeps 003's proven decoding; an explicit map gives the
traceable native → catalogue mapping FR-006 requires, and the "unmapped fails" rule is FR-004's report.

**Alternatives considered**: mapping by English text equality (breaks when the rewrite's English
differs slightly, as 007's "Box line width" vs native "Rectangle line width"); importing every native
string under `native.*` keys whether used or not (dead keys in every locale and a catalogue the UI
never reads).

## 3. Combined-fragment messages (FR-005, FR-015)

**Decision**: a `combined` map entry is a template over native fragments, written once:

| Key (new) | Template | Native code it replaces |
|---|---|---|
| `result.age.single` | `{apparent_age} {age}` | `AgeClassifierProcessor.kt:24` |
| `result.age.range` | `{apparent_age} {age} {years} ({min} {to} {max})` | `AgeClassifierProcessor.kt:26-27` |
| `share.header` | `{classifier} {brought_to_you_by} {logo}` | `ShareUtils.kt:38` |

For each locale the importer substitutes that locale's native fragments (by name in braces) and keeps
the runtime placeholders (`{age}`, `{min}`, `{max}`, `{classifier}`, `{logo}`), so the derived message
renders to exactly what native concatenated. Entries get origin `derived` and `review: 'pending'`
until the delegated review marks them `reviewed` (FR-005). English values of these keys are written
into `en.ts` by hand to the same template (they must equal the derived English, checked). The age rule
(`rules/age.ts`) switches from concatenation to `messages('result.age.range', {...})`; the display
goldens prove en/es output is unchanged (Principle IV, no golden change).

Rewrite-only joins get messages too, so no UI or core code builds a sentence (FR-015):
`picker.premiumLabel` (`{name}, premium`), `a11y.result` (`{classifier}. {lines}`),
`a11y.lineSeparator` (`. `), `permission.denied.bodyWithGallery` (replacing the UI concatenation in
`PermissionScreens.tsx`). Result-line punctuation that native writes in code for every locale
(`label: 45%`, face-shape `Slightly: Oval, Round (40%, 30%)`, hair-style `Label (45% A / 30% B)`)
stays in the display rules as native does (A-9).

**Rationale**: reproduces native output per locale (SC-001) while giving translators whole messages.

**Alternatives considered**: hand-writing 50 age messages (unreviewable against native); keeping the
concatenation (violates FR-015).

## 4. Message format, placeholders and plurals (FR-014, FR-015, FR-030)

**Decision**: a small ICU-MessageFormat subset in the core, `packages/core/src/i18n/message-format.ts`,
without `Intl`:
- `{name}` — a named placeholder; numbers are formatted with the locale's number format (§6);
- `{name, plural, one {…} other {…}}` with `=0`/`=1` exact cases and `#` for the formatted number;
  categories `zero one two few many other`; `other` required;
- `'{'` style quoting is not needed (no native string contains braces; the checks forbid stray braces).

`Messages` keeps its call signature and gains optional params: `(key, params?) => string`. Existing
callers without params are unchanged. A parse failure is a check failure (FR-030), never a runtime
crash: at runtime a broken message falls back to the parent/English value.

**Plural rules** come from CLDR `supplemental/plurals.json` (§6) as rule strings in a generated table;
`plural.ts` evaluates them for integer operands (`n`, `i`; `v = f = t = e = 0`), the only counts the
app formats. CLDR's own `@integer` samples are the unit-test vectors for every shipped language.
Today one message needs a plural: `settings.analysisTime.value` becomes
`{n, plural, one {# second} other {# seconds}}` (English "1 seconds" was a latent defect).

**Rationale**: the core must run in Node and Hermes identically (Principle II, FR-035); Hermes'
`Intl.PluralRules` support differs by platform/build, and 003 already rejected `Intl` for numbers.

**Alternatives considered**: `intl-messageformat`/FormatJS (depends on `Intl.PluralRules` and
`Intl.NumberFormat`, needs polyfills that are large and still platform-dependent); `make-plural` at
runtime (a dependency for ~150 lines we can test against CLDR samples directly); i18next plurals
(suffix keys, `Intl` again).

## 5. Locale tags, matching and fallback (FR-002, FR-008, FR-009)

**Decision**: the core's `LOCALES` table (`packages/core/src/i18n/locale-data.ts`, generated by the
import from the folder list, checked by Jest) lists 51 tags: `en` (source), the 49 native folders
mapped to BCP-47 (`ar`, `ar-EG`, `fil`, `pcm`, `bg`, `bn`, `bs`, `ca`, `cs`, `de`, `el`, `en-AU`,
`en-GB`, `en-US`, `es`, `et`, `fa`, `fi`, `fr`, `ha`, `hi`, `hr`, `hu`, `id` (`in`), `it`, `he`
(`iw`), `ja`, `jv`, `ko`, `lt`, `lv`, `mt`, `nl`, `nb` (`no`), `pl`, `pt`, `ro`, `ru`, `sk`, `so`,
`sq`, `sr`, `sv`, `sw`, `th`, `tr`, `uk`, `ur`, `vi`, `zh-Hant` (`zh`)), and `zh-Hans`. Each has
direction, parent (`ar-EG`→`ar`, `en-*`→`en`), native folder, and `genderedForms` (computed, §9).

`resolveLocale(preferred: readonly string[], platform: 'ios' | 'android')` in `locales.ts`:
1. normalise each tag: case, `_`→`-`, legacy codes (`in`→`id`, `iw`→`he`, `no`→`nb`, `tl`→`fil`,
   `ji`→`yi` ignored), Chinese script inference (`zh-CN`/`zh-SG`/`zh-Hans*` → `zh-Hans`;
   `zh-TW`/`zh-HK`/`zh-MO`/`zh-Hant*` → `zh-Hant`; bare `zh` → `zh-Hans` on iOS, `zh-Hant` on
   Android, spec Edge Cases);
2. for each entry in order: exact supported tag → match; else language-only (`es-MX` → `es`,
   `ar-SA` → `ar`, `pt-BR` → `pt`) → match; the first entry that matches wins (Basque then Spanish →
   Spanish);
3. nothing matches → `en`.

Lookup fallback (FR-009): active table → parent table (if any) → `en`; never a raw key in production.
`createMessages` keeps "key itself" only as a last resort that the checks make unreachable (every key
has an English value, enforced by the `Record<AppMessageKey, string>` type).

**Rationale**: matches iOS/Android's own resolution closely, honours the per-app language (it is the
first entry the OS reports, §8) and keeps all logic in the core with Jest tests (FR-035).

**Alternatives considered**: `Intl.Locale`/`Intl.getCanonicalLocales` (not in every Hermes build;
legacy codes differ); expo-localization's `languageCode` only (loses `ar-EG`, `en-GB`, script).

## 6. Number and percent formats from a pinned CLDR (FR-012, FR-013)

**Decision**: `scripts/i18n/build-cldr.ts` reads the pinned devDependencies `cldr-core` 49.0.0 and
`cldr-numbers-full` 49.0.0 and writes `packages/core/src/i18n/cldr-data.ts` (generated, committed)
with, for each shipped language (and `en`): default numbering system digits, percent pattern (prefix,
suffix, spacing characters exactly as CLDR has them, e.g. `fr` `#,##0 %` with U+202F), percent sign,
minus sign, decimal and group symbols, grouping sizes, and the plural rule strings (§4). The header
names the CLDR version. `formatPercent(value, locale)` keeps 003's half-even algorithm and only reads
the pattern and digits from the table; new `formatNumber(n, locale, { maxFractionDigits })` formats
ages, ranges, seconds and the line width (FR-013). Digits follow the locale's default numbering
system everywhere: results, share images, accessibility labels, settings values (A-10).

The en-US/es exception (spec Assumption "Percent reference"): a Jest check asserts that the CLDR
table reproduces 003's recorded display goldens for `en` and `es`; if CLDR ever disagrees, an override
in the table wins for those two locales, with the native value (none needed with CLDR 49: `en`
`#,##0%`, `es` `#,##0 %` with U+00A0, as 003 shipped).

Number **entry** (007's Settings dialogs) keeps Latin digits as typed and accepts `.`, the locale's
decimal symbol, and Arabic-Indic/Extended digits, normalised by the core parser (A-11); the
`decimal-separator.ts` adapter's `Intl` lookup is replaced by the table.

**Rationale**: identical text on Node, iOS Hermes and Android Hermes; extends 003 §3 instead of
replacing it.

**Alternatives considered**: `Intl.NumberFormat` (platform divergence, half-expand rounding, 003 §3);
hand-typed per-locale patterns (error-prone for 51 tags, unreviewable).

## 7. Right-to-left layout (FR-016 to FR-019)

**Decision**:
- `expo-localization` 58.0.5 config plugin with `supportsRTL: true` (Android `supportsRtl`, iOS
  RTL allowed).
- Direction follows the **resolved app locale**, not the system (spec Assumption). At start-up
  `src/adapters/locale/layout-direction.ts` compares `I18nManager.isRTL` with the resolved locale's
  direction; if they differ it calls `I18nManager.allowRTL(rtl)` and `I18nManager.forceRTL(rtl)` and
  reloads once with `reloadAppAsync()` from `expo`. A reload guard (a `preferences.json` key with the
  attempt's target direction and process start time) stops a second reload if the platform still
  disagrees; the app then logs locally and carries on with the platform direction (A-12).
- Layout uses start/end everywhere (002 contract already requires it); RN mirrors `row`, margins and
  `start`/`end` automatically under RTL.
- Directional icons (back arrows, chevrons) flip with `transform: [{ scaleX: -1 }]` when RTL, through
  one `DirectionalIcon` component; camera, gallery, crown, share and status icons never flip (FR-016).
- The camera preview, the still image and the face-box overlay sit in a container with
  `direction: 'ltr'` so their pixel coordinates (`left`) are not swapped by RTL (FR-019). Result
  lines are a separate layer that follows the app direction: anchored bottom-end and
  `textAlign: 'right'` with `writingDirection: 'rtl'` in RTL (FR-017).
- Share images already support `direction: 'rtl'` (005 compose); the snapshot now takes the
  resolved direction, and 005's `rtl` share reference is re-recorded with real Arabic catalogue
  strings instead of 005's test-only strings (Principle IV call-out; A-13).
- Bidi (FR-018): catalogue values are stored as translated; result lines are rendered as RTL
  paragraphs so the Unicode bidi algorithm orders digits, `%` and Latin runs. CLDR's Arabic percent
  sign already carries U+061C. Placeholders whose value is in another script (`{logo}` = FaceBreak,
  `{classifier}`) are wrapped in FSI…PDI isolates by the formatter when the message's locale is RTL.

**Rationale**: RN's I18nManager decides direction natively at start; forcing it from the resolved
locale is the documented way to make the JS-chosen language decide. Separating the image layer from
the text layer is the only way to mirror controls without mirroring pixels.

**Alternatives considered**: relying on the system direction only (wrong when the first supported
language differs from the system's first language, or for the test launch argument); mirroring with
manual `flexDirection` swaps (every screen would carry direction logic).

## 8. Per-app language and locale changes (FR-027 to FR-029, US5)

**Decision**:
- `app.config.ts` adds `['expo-localization', { supportsRTL: true, allowDynamicLocaleChangesAndroid:
  true, supportedLocales: { ios: SHIPPED_LOCALE_TAGS, android: SHIPPED_LOCALE_TAGS } }]`, the list
  imported from the core (`SHIPPED_LOCALE_TAGS`, the 51 tags, never pseudo-locales). The plugin writes
  iOS `CFBundleLocalizations` and Android `res/xml/locales_config.xml` + `android:localeConfig`.
- `app.config.ts` also sets Expo `locales` with one entry per tag: `NSCameraUsageDescription` from the
  new catalogue key `permission.ios.cameraUsage` and `CFBundleDisplayName: 'FaceBreak'`, so iOS gets a
  real `<tag>.lproj/InfoPlist.strings` per locale (the per-app list then shows exactly these) and the
  camera prompt is localized.
- A repo test (`tests/repo/locale-config.test.ts`) evaluates the config and asserts both lists equal
  the core's list (FR-029); a prebuild check in the Android/iOS build steps asserts the generated
  `locales_config.xml` and `Info.plist` do too.
- Runtime: `src/adapters/locale/device-locales.ts` reads `getLocales()` (iOS: `Locale.preferred
  Languages`, which already puts the per-app choice first; Android: `LocaleListCompat.getDefault()`,
  which Android 13+ sets to the per-app locale) and subscribes through `useLocales()`. A root
  `LocalizationProvider` re-resolves on change and on `AppState` `active`; screens read messages from
  context, and the live pipeline gets `setLocalization()` so the next frame's lines use the new
  language without resetting averages (spec Edge Cases). A direction change goes through §7's reload.
- `allowDynamicLocaleChangesAndroid` stops Android recreating the activity on a locale change;
  iOS kills the app when the per-app language changes, which the spec accepts.

**Rationale**: the official Expo plugin covers both platforms from one list; generating the list from
the core makes drift impossible (FR-029).

**Alternatives considered**: a custom config plugin (duplicates expo-localization 58's options);
an in-app picker (spec Assumption: none).

## 9. Gendered strings (FR-020, FR-021, US6)

**Decision**: no new mechanism. The 45 `_masculine`/`_feminine` pairs are ordinary `result.*` keys
imported for every locale; `isGenderedTable` (003) now runs over every table, and the build writes the
resulting list into `locale-data.ts` (`genderedForms: true` for the locales where any pair differs,
expected 37 of 49 native folders plus `zh-Hans` if its conversion keeps a difference). A Jest check
asserts the computed list equals the generated field, and that in every non-gendered locale the
feminine and masculine outputs are identical (US6 AC2). 003 A-6's deferred work is done here:
`displayGoldenCases` produces core-generated feminine/masculine display goldens for each gendered
locale (`golden/display/locales/<tag>.json`), reviewed by sampling under "Delegated reviews".

**Rationale**: 003 built the selection and lookup; 008 only supplies the strings.

## 10. Pseudo-locales (FR-032, US7 AC4)

**Decision**: `pseudoLocalize(text, mode)` in `packages/core/src/i18n/pseudo.ts` (pure, tested):
- `accented` (`en-XA`): each ASCII letter → an accented look-alike (Android's en-XA map), placeholders
  and `#` left intact, text wrapped in `[` … `]`, then padded with `one two three …` words to at least
  `ceil(1.4 × length)` and at least length + 4 characters (expansion ≥ 40 %);
- `bidi` (`ar-XB`): the same text wrapped in U+202E … U+202C (right-to-left override) inside `[`…`]`,
  with direction `rtl`.
The tags and the two `LocaleDefinition`s (format locale `en`, direction `ltr`/`rtl`) live only in
`src/testing/pseudo-locales.ts` with the marker `FACEBREAK_PSEUDO_LOCALE`; the production stub has no
pseudo-locale. A new release-guard surface `pseudo-locales` lists the marker plus the strings `en-XA`
and `ar-XB` (FR-032), so a production bundle containing either fails `release-guard`.

**Rationale**: Android's standard tags and scheme, reproduced in JS so both platforms behave the same
and the core can test it; the `src/testing/` swap is the existing mechanism for test-only code.

**Alternatives considered**: Android's built-in pseudo-locales (`pseudoLocalesEnabled`) (Android only,
and our strings are not Android resources).

## 11. Automated checks (FR-030, FR-031, FR-034)

**Decision**:
- **Catalogue Jest suite** `packages/core/src/i18n/catalogue.check.test.ts` (runs in the normal Jest
  gate, reads the records through a tiny loader in `scripts/i18n/records.ts`; the core test imports
  only JSON, no `fs` in core code):
  missing key without fallback mark; extra key; empty value; placeholder set ≠ English (names and
  kinds, plural vs plain); plural message missing a category its language requires (CLDR) or with an
  unknown one; unparsable message; `FaceBreak` present in English but missing or altered in the
  translation (FR-011); generated tables out of date; native-origin entry not equal to its native
  evidence after decoding (SC-001); derived entry not equal to its template over the native fragments;
  `machine` entries not `reviewed`; per-locale count of values identical to English without an
  `identicalToEnglish` mark, written to `artifacts/i18n-report.json` and asserted 0 for pcm, fil, ha,
  mt (FR-026, SC-004) and for every locale at release (SC-002). Every failure names locale, key and
  (for placeholders) the placeholder.
- **Import tests** on a fixture native tree (`scripts/i18n/__fixtures__/native`, extended with a
  regional folder, a `b+` folder, a retired string and a conflict case): determinism (run twice,
  byte-identical, SC-003), conflict exit code and report, unmapped-string failure.
- **Lint rule** `facebreak/no-literal-ui-text` in a local ESLint plugin (`eslint-rules/`), on
  `app/**` and `src/**/*.tsx` except `src/testing/**` and tests: flags JSX text containing a letter,
  string literals (and template literals with text) in `accessibilityLabel`, `accessibilityHint`,
  `aria-label`, `title`, `placeholder`, `label`, `headerTitle`, and the message arguments of
  `Alert.alert`, `ToastAndroid.show` and `AccessibilityInfo.announceForAccessibility`; and
  `{error.message}`/`String(error)` rendered in JSX (FR-024). Allow list:
  `eslint-rules/ui-text-allow.json` (`FaceBreak`, punctuation-only strings). Tested with ESLint's
  `RuleTester` under Jest.
- **Release guard**: the `pseudo-locales` surface (§10).
- **Maestro**: §12 flows join the device lanes (FR-033, FR-034).

**Alternatives considered**: `eslint-plugin-i18next`'s `no-literal-string` (too noisy for RN props
and not aware of our allow list; a 100-line local rule is easier to test); a separate verify check for
the catalogue (Jest already runs in every gate tier).

## 12. Translation workflow for new strings and weak locales (FR-022 to FR-025)

**Decision**:
- "Machine translation" is produced by the coding agent itself (no paid or keyed translation service:
  nothing costs money or needs a credential), in batches, through `npm run i18n:apply -- <batch.json>`
  which writes values with origin `machine`, `review: 'pending'` and a batch id. The delegated review
  (constitution "Delegated reviews") checks each batch and flips `review` to `reviewed`, recorded in
  "Delegated reviews" below.
- **Glossary** `i18n/glossary.json`, generated by `npm run i18n:glossary` from the imported native
  translations: per locale, the eleven classifier names, "Premium", "Free", "Settings", "Share",
  "Live Video", "Photo Analysis" and the brand rule (`FaceBreak` never translated). Batches must use
  these terms; the check asserts the classifier name appears verbatim where English uses it inside a
  message (for example `premium.description.free` names Ancestry and Character Flaws).
- Tone: playful where the English is playful (premium descriptions, settings summaries); plain and
  precise for permissions, purchases, privacy and errors.
- **Weak locales** (FR-025): `npm run i18n:status` lists, per locale, entries identical to English.
  Each is either re-translated (origin `machine`) or marked `identicalToEnglish` with a reason
  (`loanword`, `proper noun`, `number/punctuation`) under the delegated review. Native-origin entries
  replaced this way are excluded from the SC-001 equality check and reported by origin (A-2).
- **Simplified Chinese**: `npm run i18n:import` also writes `zh-Hans` by converting every `zh-Hant`
  native value with `opencc-js` 1.4.2 (`tw` → `cn`, pinned devDependency), origin `derived`
  (`opencc tw→cn` evidence), then the same machine-translation review pass fixes vocabulary that
  differs between regions (e.g. 软件/軟體-type pairs) and marks entries `reviewed`.
- **Privacy notice**: translated like other strings; a new key `privacy.translationNote` ("This
  translation is provided for convenience. If it differs from the English notice, the English notice
  applies.") shows in every non-English locale (spec Assumption). Not legal sign-off (A-1).

**Rationale**: satisfies FR-023's origin tracking and review with no cost or credential, and keeps
weak-locale progress measurable (FR-026).

## Assumptions

Decisions taken unattended during `/speckit-clarify` (session 2026-12-19); each is also recorded in
spec.md § Clarifications.

- **A-1 Delegated reviews**: every review the spec assigns to the maintainer (FR-005 combined-fragment
  messages, FR-023 machine translations, FR-025 loanword confirmations, the Simplified Chinese pass) is
  performed by the coding agent under constitution v1.3.0 "Delegated reviews" and logged below.
  Translating the privacy notice (spec 007) is a machine-translation review, not legal sign-off: the English
  notice stays authoritative and each translation says so (spec Assumptions), so no maintainer-only step
  is needed for it.
- **A-2 SC-001 scope**: native-equality applies only to entries whose origin is still native import;
  re-translated (FR-025) or fixed entries are reported by origin instead.
- **A-3 Re-import conflicts**: edited entries are kept; the import lists conflicts and exits non-zero.
- **A-4 Percent and number formats**: a committed per-locale table generated from a pinned CLDR release,
  applied without `Intl` (extends 003 research §3 from en/es to every shipped locale).
- **A-5 Pseudo-locale tags**: `en-XA` (LTR) and `ar-XB` (RTL), Android's standard tags, used on both
  platforms in development and test builds only.

Decisions taken unattended during `/speckit-plan`:

- **A-6 English stays in `en.ts`** (FR-001). The feature specs own English wording and already edit
  `en.ts`; only non-English locales move to record files (§1). The English "record" for checks is
  `EN_MESSAGES`.
- **A-7 "Superseded" native strings are exclusions, not gaps** (FR-004, SC-001). About 40 native
  strings belong to surfaces the rewrite replaced with new, separately reviewed English (native
  exception toasts such as `failed_to_start_camera_source_exception`, `low_storage_error`,
  `download_error`, `pref_title_segmentation_raw_size_mask`, `name_still_image_activity`,
  `premium_status_description_premium_pending` with its pay.google.com advice, `message_premium_purchased`
  with the order ID). Showing their translations under the new keys would show text that means
  something else. They are listed in the native map as `exclude: 'superseded'` with the replacing key
  or spec; the import report counts them separately from `retired`. SC-001 is measured as: every
  native string is imported, derived, retired or superseded (100 % accounted), and every imported or
  derived entry equals native. A native string whose meaning the rewrite keeps with only cosmetic
  English changes (007's settings labels, "Send to…", "Failed to share image", "Purchase canceled.")
  is mapped (`key`), with `englishDiffers: true` and a delegated review note, as 007 A-23 already did
  for Spanish.
- **A-8 Locale count**: 51 tags ship: `en`, the 49 native folders (including `en-AU`, `en-GB`,
  `en-US`) and `zh-Hans`. "50 locales" in the spec counts the 49 plus Simplified Chinese besides
  English. System per-app lists therefore show 51 entries (SC-008: not lower than native).
- **A-9 Result-line punctuation stays in the display rules.** Native builds `label: 45%`, the face-shape
  group lines and the hair-style compound line with code punctuation in every locale, and the display
  goldens pin that output. FR-015 targets sentences; these are data lines whose order the translators
  never controlled natively. Converting them would change native output in every locale, which SC-001
  forbids. Only the word-bearing sentences (age, share header) become messages (§3).
- **A-10 Digits follow CLDR's default numbering system everywhere** (FR-013, Edge Cases). Native
  formatted ages with Kotlin string concatenation (Latin digits) but percentages with ICU (native
  digits, e.g. Arabic-Indic in `ar`). The spec requires one consistent system, so ages and ranges in
  `ar`, `ar-EG`, `fa`, `bn` (and any locale CLDR defaults to non-Latin digits) now use the same digits
  as the percentages. The words and their order still equal native (SC-001 compares catalogue values,
  which hold placeholders, not digits).
- **A-11 Number entry accepts every digit form.** 007's numeric dialogs prefill with Latin digits and
  accept Latin, Arabic-Indic and Extended Arabic-Indic digits plus `.` and the locale decimal symbol
  (`٫` in Arabic), so a user can type on any keyboard. Displayed values (summaries) use locale digits.
- **A-12 One reload to apply direction.** When the resolved language's direction differs from the
  platform's, the app restarts its JS once on that launch (`reloadAppAsync`). This happens only when
  the language changes direction (first launch in an RTL language, a per-app language switch, a test
  launch argument). A guard prevents loops; if the platform still disagrees, layout follows the
  platform and text follows the language, logged locally.
- **A-13 005's `rtl` share reference is re-recorded** with real Arabic catalogue text and Arabic digits
  instead of 005's fixed test strings (005 A-16), and A-39's iOS Arabic-tail spacing is re-checked
  against it. This is an intentional golden change, called out in the pull request (Principle IV).
- **A-14 Test-build locale override**: the `locale` launch argument (003) accepts every shipped tag
  plus `en-XA` and `ar-XB` in test builds and replaces the device list; production ignores it (the
  stub returns no override). US5 flows do not use it: they set the real per-app language (§ flows in
  [contracts/test-launch.md](contracts/test-launch.md)).
- **A-15 Italian on-device gender check uses Emotions if no Character fixture qualifies.** 003 A-31
  found no fixture with Character references and a clear Female margin. The US6 flow uses the
  fixture `emotions/pipeline-01` (clear Female) and the gendered Emotions wording in Italian if the
  implement stage confirms the same gap; the Character feminine labels are covered for every locale by
  §9's Jest goldens.
- **A-16 iOS camera prompt is localized.** `NSCameraUsageDescription` comes from the new key
  `permission.ios.cameraUsage` per locale via Expo `locales` (§8). English keeps 002's reviewed text.
- **A-17 Clipping (SC-007) is checked three ways.** Maestro cannot measure ellipsis: the pseudo flow
  asserts each covered control's full pseudo text including the closing `]` is visible; a lint rule
  forbids `numberOfLines` on catalogue text unless the line carries
  `// i18n-clip-ok: <reason>`; and the flow saves screenshots as CI artifacts, inspected under the
  delegated review for the pull request.
- **A-18 Device flows are seven** (FR-033 and the stories' Independent Tests): `locale-japanese`
  (US1, also Premium and Settings), `locale-arabic` (US2, FR-033), `locale-pseudo` (`en-XA`, US7 AC4),
  `locale-portuguese-permission` (US3 AC1), `locale-korean-share-failure` (US4), `locale-hebrew-per-app`
  (US5) and `locale-italian-gender` (US6). German Premium/Privacy/About (US3 AC2), Swahili fallback
  (US3 AC3) and `ar-XB` mirroring are Jest render tests; the Arabic flow covers device mirroring. If
  the Android lane exceeds 001 SC-003's 30-minute budget, the flows go into a third shard as 005 A-40
  did, rather than being dropped.
- **A-19 CLDR 49.0.0** (`cldr-core`, `cldr-numbers-full`, latest on npm at planning time) and
  **opencc-js 1.4.2** are pinned devDependencies used only by generators; no new runtime dependency
  except `expo-localization` 58.0.5 (the SDK 58 line).
- **A-20 Retired strings**: `failed_to_obtain_consent`, `failed_to_load_consent_form`,
  `pref_privacy_analytics_*`, `pref_privacy_personalized_ads_*`, `pref_gdpr_*`,
  `message_usage_data_collection_*`, `message_personalized_ads_*`, `message_current_settings`
  (consent summary toast) are `exclude: 'retired'`. `pref_category_privacy` and
  `pref_privacy_in_app_reviews_*` stay mapped (007 kept a Privacy group and the review switch).
- **A-21 Store listing and Play product text** remain a release task (spec Assumption); nothing in
  this plan touches them, so no maintainer action is needed for 008.
- **A-22 Production switches language only when the catalogue is complete.** The completeness,
  review and weak-locale catalogue rules (contracts/checks.md C1, C10, C11) are introduced in the
  commit that completes the last translation batch; until then production keeps 003's English-only
  stub. No check is relaxed and no placeholder `fallback` marks are used as a stop-gap; the pull
  request cannot leave draft before all rules run green (plan § Implementation notes).
- **A-23 Native map wording differences** are reviewed per entry. Where the rewrite's English for a
  mapped key differs only cosmetically from the native English (capitalisation, "Box" vs
  "Rectangle", an added word), the native translation is kept if it still says what the English says;
  otherwise the name becomes `superseded` and the key is machine translated. The decision for each
  `englishDiffers` entry is logged in "Delegated reviews".

Decisions taken unattended during `/speckit-tasks`:

- **A-24 Story phase order follows priority, not spec numbering.** tasks.md orders the phases US1, US2,
  US3 (P1), US4, US5, US7 (P2), US6 (P3). The importer, records, generated tables and the import-data
  catalogue rules are Foundational because every story reads them; US7's own phase holds only the lint
  rule, pseudo-locales, release-guard surface, seeded-failure test and pseudo flow.
- **A-25 ESLint rule tests run in the `tooling` Jest project.** contracts/checks.md places the rule and
  its `RuleTester` test in `eslint-rules/`, which no Jest project collected; `jest.config.ts` gains that
  root (tasks T003) rather than moving the rule under `scripts/`.
- **A-26 Release-only catalogue rules are written early, enabled late.** C1, C10 and C11 are written
  first as pure functions in `scripts/i18n/release-rules.ts` with a gate-run unit test on fixture
  records (tasks T073); `i18n:status` prints their current violations. The gate-run cases that apply
  them to the real records are added to the catalogue suite in the commit that finishes the last
  translation batch and switches production off the English stub (T085), per A-22. This is
  test-first, not a relaxed check. (Revised during `/speckit-analyze`: the first wording put the
  rules in `packages/core/src/i18n/catalogue.release.test.ts`, which the `core` Jest project's
  `packages/core/**/*.test.ts` pattern does collect, so it would have failed the gate or needed
  skipping.)
- **A-28 T085 runs after US4 and US7.** (Added during `/speckit-analyze`.) The errors audit (T089)
  and the lint fixes (T105) can add keys, and C1/C10 cannot pass until those keys have reviewed
  translations. T085 therefore sits in its own Phase 8b after US7, keeps its ID, and starts with a
  follow-up batch for those keys (A-27). This matches plan § Implementation notes, where the lint and
  errors step (6) precedes the translation completion step (7).
- **A-29 Native name evidence list.** (Added during `/speckit-analyze`.) The native-map test must
  check all 459 native names in CI, where the native checkout is absent, so `i18n:import` also writes
  `i18n/native-names.json` (sorted names and the native commit), committed and read by the test.
- **A-27 Translation batches by script group.** New-key translation runs in five batches (European
  Latin; Cyrillic and Greek; RTL; Asian scripts; African, Pidgin, Filipino and Maltese with the
  weak-locale pass), then an identical-to-English pass and the zh-Hans pass, each logged separately
  under "Delegated reviews". Keys found later by the errors audit or the lint fixes get a follow-up
  batch before production switches.
- **A-30 Arabic digits follow CLDR 49 exactly.** CLDR 49's default numbering system for `ar` is
  `latn`, so `ar` result lines use Latin digits (as the e2e expected line `العمر الظاهري: 100` does);
  `ar-EG`, `fa` and `bn` default to native digits and use them. A-10 stands: the data decides, not a
  per-language rule. (Added during implementation.)
- **A-31 Locale count is 52.** The native checkout at the pinned commit has 50 `values-*` folders that
  map to a shipped tag (A-8 counted 49), so with `en` and `zh-Hans` (derived through OpenCC, its
  share header folder is `null`) 52 tags ship. `all-locales.test.ts` iterates `SHIPPED_LOCALE_TAGS`,
  so the number lives in one place.
- **A-32 Percent and number details.** French percent uses U+00A0 before `%` as CLDR 49 gives it;
  percent formatting has no grouping (values are 0-100). `en-results.ts` changed only its header
  line; the combined fragments keep their result keys. Missing placeholder params throw in tests
  (strict) and fall back to the raw pattern in production (lenient), so a translation slip cannot
  crash the app.
- **A-33 Pseudo-locale release-guard marker.** 009's release-guard marker pattern rejects the bare
  strings `en-XA` and `ar-XB` as markers (too short and they look like locale data), so the
  `pseudo-locales` surface uses only the `FACEBREAK_PSEUDO_LOCALE` marker, which sits in the same
  module as the pseudo tags; the production stub has neither.
- **A-34 New key `permission.blocked.bodyWithGallery`.** The blocked (Settings) camera message also
  concatenated the gallery sentence; FR-015 forbids concatenation, so it gets its own key (English:
  "Camera access is off, so live analysis can't run. To turn it on, allow camera access for FaceBreak
  in Settings. You can still analyse photos from your gallery."), added to contracts/strings.md.
- **A-35 Per-app language flow.** `locale-hebrew-per-app.yaml` carries a `# device-setup:
  app-locales=he` header that the e2e check applies before the flow and resets after it (Android
  `cmd locale set-app-locales`, iOS the app's `AppleLanguages` preference via `simctl spawn defaults`).
  The flow still clears state on its first launch (the repo rule for every flow): Android keeps
  per-app locales in the system across `pm clear`; on iOS clearing state may delete the preference,
  so the launch also passes `AppleLanguages: "(he)"`, the launch-argument form of the same per-app
  language (Xcode's App Language option), which Android ignores and the app's launch-argument
  parser ignores as an unknown key. A simctl timeout on the new `app languages` step is counted as
  infrastructure, like the other simulator steps.
- **A-36 Implementation placement.** The `app.config.ts` locale test lives at
  `src/config/locale-config.test.ts` (tasks named `tests/repo/`), because the scripts tsconfig that
  compiles `tests/` cannot import `app.config.ts`. `review.test.ts` is merged into
  `scripts/i18n/apply.test.ts` (one fixture for both), and the glossary tests sit in
  `scripts/i18n/status.test.ts` beside the report they share fixtures with. The glossary reads the native checkout through
  the record header's repo path, like the import.
- **A-37 Language changes remount the routes.** The `LocalizationProvider` keys its subtree by tag and
  direction, so a device language change while the app is open re-renders every screen in the new
  language (US5 AC3) without per-screen subscriptions. Number entry in Settings uses the
  device-matched locale's decimal symbol even while production text stays English (A-22).
- **A-38 Production stays English until T085.** The production `test-locale` stub resolves `['en']`
  until the catalogue is complete (A-22); the test build follows the device or the `locale` argument.
  About 88 keys added by 002-007 (privacy, premium, the 007 settings keys and others) have no value
  in any non-English locale yet; translating them (T078-T085, roughly 4,400 values) is left to the
  next iterations, and the release-only rules C1, C10, C11 stay off until then. *Resolved in
  iteration 2:* batches 2026-12-20-a to -g filled every key, C1/C10/C11 pass and run in
  `scripts/i18n/records.check.test.ts`, and the production stub now gives no list, so production
  follows the device's preferred list through `resolveLocale` (T085).
- **A-39 Superseded contracts.** 002 contracts/catalogue.md § Messages and 003 contracts/strings.md
  (the English and Spanish result tables, `i18n:import-display`) are superseded by
  contracts/localization-core.md and contracts/strings.md of this feature. The merged specs are not
  edited; their behaviour (English wording, the Spanish lines asserted by 003's flows) is unchanged
  and still tested.
- **A-40 One startup error message, detail to the developer log (T089, FR-024).** The frame-source
  error screen (`src/ui/FrameSourceErrorScreen.tsx`, shown by `app/index.tsx`, `still.tsx`,
  `premium.tsx` and the settings routes when the launch configuration is broken) showed the raw
  error code. It now shows the new key `error.startup` ("FaceBreak couldn't start. Close the app and
  open it again.") with `accessibilityRole="alert"`, and logs the code, fixture and message through
  `src/adapters/dev-log.ts` (`console.warn` with a `[facebreak:<scope>]` prefix, never shown). The
  code line (`frame-source-error`) stays visible in test builds, and in production only for a
  fixture error (which a production build cannot produce), because 001's flows assert it.
- **A-41 Audited error call sites (T089).** Every user-visible error maps to a catalogue key and
  sends detail only to the developer log: `ShareFailedBanner` / `use-share.ts` (`share.failed`;
  compose and hand-off rejections logged), `PremiumNoticeBanner` (`premium.lost.switched` with the
  translated classifier name, no longer English), `PremiumScreen` outcome and restore messages
  (`premium.outcome.*`, `premium.restore.*`), `NumberDialog` (`settings.*.invalid`), `StillScreen`
  (`still.openFailed`, `still.noFace`, `analysis.unavailable`; acquire, prepare and classify
  failures logged), `LiveScreen` / `MessageScreen` (`camera.none`, `camera.unavailable`;
  camera-start failures logged), the permission screens (`permission.*`; a rejected permission
  request is logged and treated as denied), and `FrameSourceErrorScreen` (A-40). `app/golden.tsx`
  is test-only and its production branch now renders an empty view (its English title was
  removed, FR-031). The app has no `Alert`, `ToastAndroid` or announcement calls.
- **A-42 Formatted values go through placeholders.** About, Licenses, License detail and Privacy
  build their version and date lines with message parameters (`messages(key, params)`) instead of
  `.replace` on the template, so plural and bidi rules apply. The Premium price line keeps its
  existing composition: routing it through the message formatter adds bidi isolates around the
  Arabic price, which 006's tests pin as absent.
- **A-43 Translation batches are delegated machine translations.** Each batch was written per
  locale by Claude (delegated by the maintainer), using the native glossary names for Ancestry
  and Character Flaws and the native address form of each locale (formal: de Sie, fr vous, cs/sk
  vy, hu Ön, lt/lv jūs, sq ju, tr siz, bs vi, bg/el/ru/uk вы-form, fa/ur formal; informal where the
  native app is: es, ca, it, ro, hr, sr, pl, nl, nb, sv, fi, et, sw, ha, mt, fil). "FaceBreak" is
  never inflected: where a language attaches case endings or particles, the sentence is rephrased
  ("sovellukselle FaceBreak", "FaceBreak 앱은", "FaceBreak-কে"). Composite keys
  (`settings.open`, `settings.dialog.*`, `common.back`, `picker.premiumLabel`, `a11y.*`,
  `premium.price`, `permission.*.bodyWithGallery`) are derived from the locale's own values.
- **A-44 Weak-locale pass decisions (FR-025).** Filipino: English adjectives in Character, Character
  Flaws, Ancestry and a few hair colours were retranslated (origin `machine`, native kept in
  `replacedNative`), and the classifier names became "Pinagmulang Lahi", "Pagkatao" and "Mga
  Kapintasan ng Pagkatao"; Android-Filipino loanwords (Display, Privacy, Classifier, hair-style
  names) are marked `loanword`. Hausa: colours, face shapes, physical features and "Emotions" were
  retranslated; hair-style names are `loanword`. Maltese: settings title "Issettjar", face shapes,
  Flirty/Grumpy, Blond and features were retranslated; the remaining hair-style names are
  `loanword`. Nigerian Pidgin is English-lexified: single-word labels and settings names are the
  same words in Pidgin and are marked `same in this language`; sentences (purchase, cancel,
  share header, chooser, apparent age) were retranslated into Pidgin. Swahili and Somali: the
  three or two leftover English results were retranslated. Values that are proper nouns
  (Polynesia, Scandinavia) are marked `proper noun`. Where retranslation made a non-gendered
  locale's feminine and masculine values equal (Swahili Melodramatic), the locale's gendered flag
  follows the table (C12).
- **A-45 Italian gender flow uses Emotions (T116).** No Character fixture has a clear Female margin
  (003 A-31), so `locale-italian-gender.yaml` uses `emotions/pipeline-01` (A-15), which asserts
  the feminine "Arrabbiata".
- **A-46 zh-Hans mainland vocabulary.** The `opencc tw→cn` entries were read in full. Fixed with a
  `machine` batch: 设定→设置, 人工智慧→人工智能, 即时视讯→实时视频, 应用程式→应用, 太阳眼镜→太阳镜,
  and the Taiwan transliterations of country names (索马里, 肯尼亚, 埃塞俄比亚, 意大利, 尼日利亚,
  朝鲜和韩国). The rest reads as standard mainland Chinese and was set `reviewed`.
- **A-47 The `rtl` share reference stays on its test strings until CI re-records it (T064).** The
  share snapshot already carries the resolved direction (live and still environments). Re-recording
  `golden/references/share/{android,ios}/rtl` needs the device lanes of the CI run (T121), which
  this pipeline stage does not run, so the reference case and its images are unchanged here.
- **A-48 Both RTL flags follow the target direction (review finding).** React Native's Android
  `I18nUtil.isRTL` is `supportsRtl && (forced || (allowed && device language is RTL))`, so
  `forceRTL(false)` alone cannot give an LTR layout on a device whose language is right-to-left but
  not shipped (Pashto, Sorani, Uyghur, Sindhi, Yiddish, Dhivehi resolve to English). The reload now
  calls `allowRTL(target === 'rtl')` and `forceRTL(target === 'rtl')`. expo-localization 58 does
  not undo this: `supportsRTL: true` is the plugin default, so the plugin writes no
  `ExpoLocalization_supportsRTL` resource or plist key, and the module's `resolveRTL` applies the
  default `allowRTL(true)` on the first start only (it records `supportsRTLSetByConfig = false`
  and returns nothing afterwards). The app's own flags persist from then on. No `forcesRTL` option.
- **A-49 The provider fails open on a direction change (review finding).** While a reload for the
  direction is pending the provider renders nothing, as before. It now renders with the platform
  direction, and logs locally, when the reload rejects, when the guard cannot be stored (then
  `ensureLayoutDirection` sets the flags for the next start and does not reload, because a reload
  without the guard could loop), or when no reload has happened 5 s after it was requested.
- **A-50 C11 compares with the English a user sees (review finding).** The identical-to-English rule
  and the `i18n:status` count compare a non-English value with the rewrite's English source and
  with every value the English locale records ship (en-US, en-GB, en-AU keep native wording such as
  "Select Image From Gallery"), matching how the spec's 408/130/53/32 baseline was measured against
  native English. This found eight pcm values that were still native English (see batch
  2026-12-20-i).

- **A-51 The InfoPlist locale strings are iOS-only (CI finding).** Expo writes a locale's top-level
  keys to both iOS `InfoPlist.strings` and Android `values-b+<tag>/strings.xml`. On Android the keys
  `CFBundleDisplayName` and `NSCameraUsageDescription` have no default-locale value, so release lint
  (`ExtraTranslation`, fatal in `lintVitalRelease`) failed the build. `app.config.ts` nests each
  entry under `ios`, which Expo merges into `InfoPlist.strings` only. Android needs neither key: the
  app name comes from `app_name` and the camera rationale is shown in JS.
- **A-52 The harness, not Maestro, clears the Hebrew flow's data (CI finding).** Run 50608102596
  showed `locale=en-US dir=ltr` in `locale-hebrew-per-app.yaml` on Android: Maestro's
  `clearState` runs `clearApplicationUserData`, which also clears the per-app language set by
  `cmd locale set-app-locales` just before (the earlier assumption that it survives was wrong). The
  Android driver's device setup now runs `pm clear` first and then sets the language, and the flow
  launches with `clearState: false`, so the flow still starts from clean app data on Android. On iOS
  the `-AppleLanguages (he)` launch argument sets the language whatever the stored preferences; the
  flow asserts nothing that depends on stored app data there. The repo test expects
  `clearState: false` for device-setup flows and `true` for every other flow, as before.
- **A-53 The Android harness closes another app's "isn't responding" dialog before each attempt
  (CI finding).** In run 50624868721, android (1) ran out of its 30 minutes because a "Pixel Launcher
  isn't responding" dialog covered the app in every flow from the second on (the same as 006 run
  50531580166). 006 A-44's `hide_error_dialogs` plus a configuration change did not prevent it.
  Before every flow attempt the Android driver now reads `dumpsys window windows` and, for each
  "Application Not Responding: <process>" window of an app other than the test app, runs
  `am force-stop` on it; the system removes the dialog with the process. A dialog for the test app
  itself is left, so a real hang of the app still fails its flow. No flow or assertion changed.
- **A-54 Three Android e2e shards (CI finding).** With 008's flows the two shards that passed took
  24-26 minutes (runs 50612748334, 50624868721), so one retry or a slow runner crossed the 30-minute
  limit (001 SC-003). `ci.yml` now runs three shards (`FACEBREAK_E2E_SHARD: k/3`); shard 1's
  artifact keeps the name `verify-android`, shards 2 and 3 add `-2` and `-3`.

## Validation log

- 2026-12-20, CI stage (T121/T122), head c45de1f, run 50630687216: `gate` PASS.
  - Android: shards 1-3 took 18.7, 24.4 and 18.6 minutes (A-54) and passed, with
    `classifier-persistence` and `locale-korean-share-failure` flaky (passed on retry 2/2); the
    16 KB lane passed. All seven `locale-*` flows passed on Android. No "isn't responding" dialog
    had to be closed in this run (A-53).
  - `golden-share-android` 6/6 against 007's references: the `rtl` image did not change, so A-13's
    re-record was not needed on Android.
  - iOS: `build-ios` and `permissions-ios` passed; `golden-ios` timed out on launch and the rest on
    install (failure kind `infra`). So no `locale-*` flow, no golden and no `rtl` share image has
    run on iOS yet (T064 iOS half, 005 A-39 re-check open).
  - Earlier rounds: runs 50607195350 (A-51), 50608102596 (A-52), 50612748334 (device lost),
    50624868721 (A-53, A-54).

## Delegated reviews

- **Native map (T019-T021).** Reviewed every `englishDiffers` entry of `i18n/native-map.json` against
  the native `values/strings.xml`: each maps a native name to the rewrite key with the same meaning;
  wording differences are the 002-007 rewrite's English, kept. Superseded names stay exclusions (A-7).
- **New English wording (T042, T074).** Checked `permission.denied.bodyWithGallery`,
  `permission.blocked.bodyWithGallery` (A-34), `permission.ios.cameraUsage` (002's text unchanged) and
  `privacy.translationNote` for plain language, one sentence per idea, and no concatenation. Accepted.
- **Derived combined entries (T047).** Reviewed `result.age.single`, `result.age.range` and
  `share.header` in every locale against the native concatenation of the same fragments (the
  native output). Each derived value equals native output, so all were set `reviewed`, except
  zh-Hans, which stays `derived` for the zh-Hans pass (T084). Native quirks were kept for parity,
  for example Spanish "Presentado por Prediction".
- **Batch 2026-12-19-pt-permission.** Eleven Portuguese `permission.*` values (origin `machine`)
  needed by `locale-portuguese-permission.yaml`. Checked placeholders, meaning against English, the
  Brazilian Portuguese of the native `values-pt` folder ("câmera", "galeria"), and length against
  the English. Accepted and marked `reviewed`.
- **expo-localization privacy review.** Read the package's native code paths used (locale and
  calendar reads, the Android per-app locale config); it reads device settings only, sends nothing,
  and stores nothing. Added to `scripts/licenses/privacy-reviewed.json`.
- **e2e expected lines for ja, ar, it.** Generated by `golden:e2e-lines` from the display rules and
  the tables; checked by reading that each line uses the locale's label, its percent pattern and,
  for `ar` and `it`, the feminine Emotions form for the Female fixture.
- **Batch 2026-12-20-a (T078; ca, cs, de, es, et, fi, fr, hr, hu, it, lt, lv, nl, nb, pl, pt, ro,
  sk, sq, sv, tr, bs, sr, id, jv, vi).** 2,167 values and 551 identical-to-English marks: the 90
  keys with no value (live, permission, still, premium, settings About/Licenses, privacy notice,
  `error.startup`) plus derived composites. Checked by `i18n:apply` (placeholders, plural
  categories per CLDR, brand form) and by reading each locale for meaning against English, the
  glossary's Ancestry/Character Flaws names, the native address form (A-43), no English fragments,
  and no inflected "FaceBreak" (Finnish and Estonian sentences rephrased). Decisions: German
  `result.flaw_bossy_feminine` → "Dominant"; Swedish eye colours (8) and Norwegian "Middels
  blond/bob" retranslated; Albanian Stern retranslated ("I rreptë"/"E rreptë"); Lithuanian Buzz
  Cut and Pig Tails retranslated; hair-style names, OK, Bindi, Magenta marked `loanword` or `same in
  this language`; Vietnamese Polynesia and Scandinavia marked `proper noun`. Marked `reviewed`.
- **Batch 2026-12-20-b (T079; bg, el, ru, uk).** 344 values, 18 marks. Same checks; Russian and
  Ukrainian use one/few/many/other; Greek Buzz Cut retranslated ("Κοντό κούρεμα"); Bulgarian OK is
  a `loanword`. Marked `reviewed`.
- **Batch 2026-12-20-c (T080; ar, fa, he, ur; ar-EG inherits ar).** 352 values. Same checks plus
  bidi: every Latin run ("FaceBreak", "Google Play", "App Store", "DNA") sits between neutral
  punctuation or spaces and needs no marks; placeholders `{classifier}`, `{version}`, `{build}`,
  `{date}` stay as whole tokens; Arabic uses zero/one/two/few/many/other, Hebrew one/two/other.
  Arabic-specific text uses "لـ FaceBreak" (prefix separated so the brand is not attached).
  Marked `reviewed`.
- **Batch 2026-12-20-d (T081; bn, hi, ja, ko, th, zh-Hant).** 531 values. Same checks; CJK and Thai
  use the locale's own punctuation in derived composites; Korean particles never attach to the
  brand ("FaceBreak 앱은"); Japanese OK is a `loanword`. Marked `reviewed`.
- **Batch 2026-12-20-e (T082; sw, so, ha, pcm, fil, mt) and the weak-locale pass.** 632 values and
  519 marks; decisions per A-44. `i18n:status` reports 0 unmarked identicals for pcm, fil, ha and
  mt (and every other locale). Marked `reviewed`.
- **Batch 2026-12-20-f (T084; zh-Hans).** 100 values (the new keys, mainland vocabulary, A-46) and
  the 384 `derived` entries read and set `reviewed` with `i18n:review --locale zh-Hans --keys`.
- **Batch 2026-12-20-g (T083; en-US).** Six values with US spelling ("analyze", "analyzes") where
  the base English uses "analyse"; en-GB and en-AU inherit the base. The identical-to-English pass
  for every other locale was folded into batches a-e (each identical value marked with a reason).
- **Batch 2026-12-20-i (pcm, review finding, A-50).** Eight Nigerian Pidgin values that were still
  the English an en-US or en-GB user sees, missed by the earlier C11 check: `bar.gallery` "Pick
  picture from gallery", `bar.takePicture` "Snap picture", `bar.share` "Share di result",
  `lens.switch` "Change di camera", `premium.purchase` "Oya buy Premium!", `settings.boxColor.title`
  "Color for di box", `settings.boxLineWidth.title` "How thick di box line be",
  `settings.licenses.title` "Di open source licenses". Checked against the native pcm summaries'
  wording ("di rectangle wey surround di face"), placeholders (none), the brand rule and length.
  Retranslated rather than marked because each is a phrase, per A-44. Native text kept in
  `replacedNative`. Marked `reviewed`; `i18n:status` now reports 0 unmarked identicals for pcm
  against the visible English, and the glossary was regenerated.
- **Batch 2026-12-20-h (th).** The two combined permission messages separate their sentences with
  a space, as Thai does between sentences.
- **Display-locale goldens (T115).** Sampled `golden/display/locales/{de,it,ar,ru,mt,he}.json`:
  each case renders the locale's own feminine and masculine forms where they differ, the shared
  case equals the table value, and the files regenerate byte-identically.
- **Lint clip review (T105, A-17).** The two `numberOfLines` uses kept (`ClassifierPicker` one line,
  `ScreenHeader` two lines) carry an `i18n-clip-ok` reason; the longest titles in de, fi and ru
  fit two lines at the default font scale by character count against English.
  The on-device screenshot review of `locale-pseudo` belongs to the CI run (T110, T121).
- **Quickstart §2 run (T119, 2026-12-20, Windows).** `i18n:cldr` unchanged on a second run;
  `i18n:import` exit 0 with 459 = 388 + 4 + 16 + 51 and 51 record files, and a second import
  leaves `i18n` and `packages/core/src/i18n` unchanged; `i18n:status` reports 0 unmarked identicals
  in every locale and "release rules C1, C10, C11: pass"; `npx jest packages/core/src/i18n
  scripts/i18n eslint-rules` 411 passed; the seeded-failure and lint steps are covered by
  `scripts/i18n/seeded-failure.test.ts` and `eslint-rules/no-literal-ui-text.test.ts`;
  `npm run verify:fast` PASS (gitleaks is not installed on this host: `secrets` not run).
  The first re-import found a defect: `i18n:apply` dropped the native evidence when a value
  replaced a `derived` entry (zh-Hans, and the fil/pcm `share.header`), so the import reported
  CONFLICTs. `applyBatch` now keeps a derived entry's native text as `replacedNative` (test added
  in `scripts/i18n/apply.test.ts`) and the twelve affected entries were repaired from the
  committed evidence.
- **Batch 2026-12-20-i (ar, he).** The seconds plural shows the number in every category ("# ثانية",
  "# שנייה"), as `formatSettingValue` requires for each CLDR category.
- **Pseudo-locale screenshots (T110, SC-007), 2026-12-20.** Reviewed `locale-pseudo`'s four
  Android screenshots from run 50630687216 (live screen, classifier picker, Premium, Settings) under
  `en-XA`. Every bracketed string is shown whole with its closing bracket; long strings wrap and
  nothing is cut off or overlaps, apart from the test-only overlay at the top of the screen. The
  result line's percent uses the `en` format. Decision: approved. Reviewer: claude (delegated by
  tombarreras). iOS screenshots: not available (simulator timeouts).
- **Batch 2026-12-22-a (privacy notice, ML Kit disclosure, 007 A-45).** 188 values, 4 keys in each
  of the 47 translated locales (ar-EG inherits ar): `privacy.noTracking.heading`,
  `privacy.noTracking.body` and `privacy.network.body` replaced, `privacy.network.mlkit` added. The
  old values said there was no analytics and that the store was the only network use; both are
  false now that ML Kit sends Google diagnostics. Checked by `i18n:apply` (brand form, no
  placeholders) and by reading each locale for meaning against English: no ads, no tracking, no
  sale of data; ML Kit runs on the device; what it sends (device and app details, performance
  measurements, events and error codes, a per-installation identifier that does not identify the
  user); photos, camera frames and results never sent; Google's use per its privacy policy; the
  store as the only other network use. `privacy.noTracking.body` names the section with the
  locale's own `privacy.network.heading` text, verbatim, in the locale's quotation marks (checked
  by the batch script). "FaceBreak", "Google", "ML Kit", "Google Play" and "App Store" kept
  in Latin script; FaceBreak never inflected (Finnish, Estonian and Hungarian rephrased; Slavic
  and Baltic locales use "alat/sada/zestaw ML Kit" or "kompanije/společnosti Google" where the
  name would otherwise decline). Address form as in each locale's existing notice (Sie, vous,
  vy, Ön, Anda, Sampeyan; tú/tu/du/ti where the notice already uses them). RTL (ar, fa, he, ur):
  Latin runs sit between spaces or neutral punctuation and need no marks; Hebrew keeps the
  prefix hyphen ("ל-Google"). Lower-confidence locales, read for meaning but worth a native
  check: ha, so, jv, mt, pcm. `i18n:status` release rules C1, C10, C11: pass; `npx jest
  packages/core/src/i18n scripts/i18n` 374 passed. Decision: approved. Reviewer: claude
  (delegated by tombarreras). Marked `reviewed` with `i18n:review --batch 2026-12-22-a`.
- **2026-12-22, CI stage: iOS share references re-recorded** (T064, iOS half; A-13, 005 A-39; `golden/references/share/ios/*.png`).
  Recorded with `npm run golden:record-share -- --from` the `verify-ios` golden-share artifact of
  CI run 51139051938 (head df43d8b, the first iOS run to reach `golden-share-ios`, after 010 A-49).
  Reviewed every image (still-fit, still-zoom-pan, live-front-mirrored, long-result, ancestry, rtl)
  side by side with the previous reference and with a per-pixel diff (threshold 24, as the check
  uses). Checked: same size (720x1280, long-result 480x1280); 0.73-0.98 % of pixels differ, all on
  the face box stroke, which is now drawn in points (thicker); header, photo, result lines, framing
  text and shadow are unchanged; no EXIF/XMP (the recorder refuses it). The `rtl` image keeps 008's
  right-to-left layout, and its Arabic title "توقع العمر مقدم من FaceBreak" has ordinary spacing
  before the Latin name (005 A-39). Decision: approved, approvedBy "claude (delegated by tombarreras)".
