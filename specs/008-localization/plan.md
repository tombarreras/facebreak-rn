# Implementation Plan: Localization

**Branch**: `008-localization` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-localization/spec.md`

## Summary

Make the rewrite speak all 49 native locales plus Simplified Chinese on day one, on iOS and Android,
without retyping a translation. 003 already has the seams: a keyed `Messages` lookup, imported English
and Spanish display strings, a CLDR-style percent formatter without `Intl`, the gendered-locale rule
and a test-only `locale` launch argument; production is English-only until now (003 A-5). 008:

- **Import**: one deterministic importer (`npm run i18n:import`, superseding 003's
  `i18n:import-display` and reusing its aapt-exact decoder) reads every `values*/strings.xml` through a
  reviewed native map (key / fragment / retired / superseded), writes per-locale **translation
  records** (`i18n/locales/<tag>.json`: value, origin, native evidence, review, marks) and generates
  typed runtime tables in the core. Re-imports keep edited entries and report conflicts (FR-007).
- **Core** (Principle II, FR-035): locale matching with legacy codes and Chinese script rules,
  parent → English fallback, an ICU-subset message formatter with named placeholders and CLDR plural
  rules, number and percent formatting from a generated CLDR 49 table (locale digits everywhere),
  pseudo-localisation, bidi isolation. Combined native fragments (age line, share header) become
  whole messages derived per locale from native fragments (FR-005).
- **Platform**: `expo-localization` 58.0.5 for the preferred-language list and its config plugin for
  iOS `CFBundleLocalizations`/Android `localeConfig` generated from the core's locale list
  (FR-027–029); per-locale iOS `InfoPlist.strings` (camera prompt). RTL: direction follows the
  resolved language, applied with `I18nManager` and one guarded reload; camera/image layers pinned
  LTR (FR-016–019).
- **Translations**: new strings from 002–007 and weak-locale gaps (pcm/fil/ha/mt) are machine
  translated by the agent in batches with a glossary, then reviewed under "Delegated reviews";
  `zh-Hans` comes from an OpenCC conversion of `zh-Hant` plus the same review (FR-022–025).
- **Checks**: a Jest catalogue suite (completeness, placeholders, plurals, native equality, review
  state, weak-locale report, generated-file freshness), a custom ESLint rule against literal UI text
  and raw error text, a release-guard surface for the pseudo-locales, and seven Maestro flows
  (Japanese, Arabic, pseudo, Portuguese permission, Korean share failure, Hebrew per-app, Italian
  gender) on the fake camera on both platforms (FR-030–034).

Technical approach and every decision: [research.md](research.md) §1–§12, A-6 to A-23.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 for scripts. No new Kotlin or Swift.

**Primary Dependencies**: existing: Expo SDK 58 (`expo` 58.0.26, `reloadAppAsync`), React Native
0.88.1 (`I18nManager`), React 19.3.0, `expo-router` 58.0.32, `react-native-launch-arguments` 4.1.1,
003's `Messages`/`formatPercent`/`isGenderedTable`/`displayGoldenCases`, 005's RTL-capable share
composer, 007's settings dialogs, 001's release guard and `src/testing/` stub swap. New (pinned):
`expo-localization` 58.0.5 (runtime + config plugin; options verified in its 58.0.5 plugin source:
`supportsRTL`, `allowDynamicLocaleChangesAndroid`, `supportedLocales.{ios,android}`); devDependencies
`cldr-core` 49.0.0, `cldr-numbers-full` 49.0.0, `opencc-js` 1.4.2 (generators only, A-19).

**Storage**: committed JSON records `i18n/locales/<tag>.json` (50 files), `i18n/glossary.json`;
generated TS tables in `packages/core/src/i18n/`; `preferences.json` (003) gains one key for the RTL
reload guard. No user data.

**Testing**: Jest 30.5.2 (core vectors in Node, catalogue suite, import fixture tests, ESLint
`RuleTester`, app render tests with forced locales incl. `de`, `sw`, `ar-XB`, repo config test),
release guard, Maestro on Android and iOS in CI, display goldens (en/es unchanged; core-generated
goldens for the other gendered locales, 003 A-6), share reference `rtl` re-recorded (A-13).

**Target Platform**: Android (minSdk 26; per-app language on 13+; CI emulator API 35) and iOS 16.4+
(Expo 58 minimum; CI simulator). All device work runs in CI.

**Project Type**: mobile app (Expo, CNG) with the `@facebreak/core` workspace package.

**Performance Goals**: locale resolution and table selection < 5 ms at start-up (array scan, object
lookup); message lookup O(1), formatting O(length); no per-frame allocation beyond today's line
strings; one extra JS reload only when the language's direction differs from the platform's (A-12).
Bundle growth ≈ 2 MB of string tables (51 locales × ~620 keys).

**Constraints**: no `Intl` in the core (identical output on Node/Hermes iOS/Hermes Android); no
network; no paid or keyed translation service; pseudo-locales never in production; native checkout read
only; English wording stays owned by each feature spec; no golden change except the called-out `rtl`
share reference.

**Scale/Scope**: 51 locale tags; 459 native translatable strings classified; ~620 keys (≈ 160 app keys
+ ≈ 460 imported) × 50 non-English records; ≈ 8,000 new machine translations + ≈ 620 weak-locale
re-translations + ≈ 460 zh-Hans reviews; 9 new/changed core modules; 7 scripts; 1 ESLint rule; 2
adapters; 1 provider; 7 Maestro flows; 1 release-guard surface.

No NEEDS CLARIFICATION remains: A-1 to A-5 (clarify) and A-6 to A-23 (plan) in
[research.md](research.md) settle every open point.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, plan and tasks before production code; behaviour changes update the spec first | `spec.md` is clarified (Session 2026-12-19, A-1 to A-5) with its checklist. The plan adds no behaviour beyond it; interpretations (superseded native strings, digits, punctuation in result lines, reload for direction, flow set, Italian fixture) are A-6 to A-23, each tied to a requirement. New English strings (age messages, accessibility joins, translation note) are listed in contracts/strings.md for delegated review before code | PASS |
| **II. Pure TypeScript Core** | Logic in the core; no RN/Expo/native imports; Jest in Node; thin adapters; every core module tested | Matching, fallback, message formatting, plurals, numbers, percents, pseudo-localisation, bidi isolation and the gendered list live in `packages/core/src/i18n/` with tests (FR-035). Adapters only read `getLocales()`, call `I18nManager`/`reloadAppAsync`, and render. Generated tables are plain data. `core-boundary` and the ESLint core rule still apply | PASS |
| **III. Injectable Camera Pipeline** | Injected frames through the same interface; camera features testable without a camera | No camera change. Every localization flow runs on the fake camera; the locale is injected through the existing test `locale` argument or the OS per-app language. FR-019 pins preview/image layers to LTR without touching frame handling | PASS |
| **IV. Golden-Output Model Tests** | Shipped models have golden tests; intentional golden changes called out | No model, runtime, preprocessing or postprocessing change; model and pipeline goldens untouched. en/es display goldens must stay identical after the age line becomes a message (proves FR-005). New core-generated display goldens for the other gendered locales (003 A-6) are additions. The only changed reference is 005's `rtl` share image (real Arabic strings, A-13), called out in the PR | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow for its primary scenario; fake camera only; passes on iOS and Android | Seven flows cover US1–US7 primary scenarios and FR-033 (Arabic, Japanese, pseudo) on both platforms; US5 uses the real per-app language on each OS. If the Android lane exceeds 30 min, a third shard is added rather than dropping flows (A-18) | PASS |
| **VI. No Secrets in the Repository** | No keys, keystores, profiles, credentials, `.env*` | Nothing secret is added. Translation is done by the agent offline; no translation API key exists or is needed (§12) | PASS |
| Tech constraints | Expo + TS strict; platform code behind shared interfaces; on-device; Jest + Maestro; entertainment framing | Locale and direction adapters behind small interfaces; translations keep the humorous models' tongue-in-cheek tone and the entertainment/Ancestry framing lines are translated (FR-023) | PASS |
| Privacy | No ads/analytics/tracking SDKs; data stays on device; network only for store APIs | `expo-localization` reads OS settings only; no network. Retired ad/consent/analytics strings are excluded (FR-004, A-20). Privacy notice translations state the English notice applies (A-1) | PASS |
| Release & migration | App ID, versionCode, product ID unchanged; parity with native | No ID change. All 49 native locales ship (SC-008), plus zh-Hans; weak locales kept (FR-025). Store listing text untouched (A-21) | PASS |
| Workflow & gates | Constitution Check; typecheck, lint, Jest, golden, Maestro gates | This section; checks run inside existing gate steps (Jest, lint, release guard, device lanes) (FR-034) | PASS |
| Delegated reviews | Maintainer review steps done by the agent and recorded | Combined-fragment messages, native map, every translation batch, loanword marks, the zh-Hans pass, new English strings and pseudo-flow screenshots are reviewed by the agent and logged in research.md "Delegated reviews". No legal sign-off is claimed (privacy translation is convenience text, A-1). Nothing in 008 needs credentials, accounts, money or signing, so no maintainer blocker | PASS |

**Result**: no violations. No exception is needed.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- `localization-core.md` defines pure functions and generated data in the core; UI/adapters
  (`platform-and-ui.md`) only supply the OS list and apply direction (II);
- no camera interface changes; image layers are only wrapped in an LTR container (III);
- en/es display goldens stay the regression gate for the age refactor; the `rtl` share reference change
  is the one called-out golden change (IV);
- each story maps to a flow in `test-launch.md` and a row in `quickstart.md` §4 (V);
- `pseudo-locales` is a release-guard surface with stubs; no contract contains a secret (VI, FR-032).

Still PASS. Known risks, tracked and not exceptions:
- **Android `getLocales()` and per-app language**: relies on Android 13+ updating
  `LocaleListCompat.getDefault()` for the per-app locale; `locale-hebrew-per-app` proves it. Fallback if
  it does not: read `AppCompatDelegate`/`LocaleManager.getApplicationLocales()` through a few lines in
  an existing local module, behind the same `preferredLocaleTags()` adapter.
- **RTL reload**: `forceRTL` persistence differs slightly between platforms; the guard (A-12) prevents
  loops and the Arabic flow proves the mirrored state on both.
- **Translation volume** (~9,000 entries): done in batches per locale group with the glossary; the
  catalogue suite blocks any unreviewed or malformed entry, so partial progress never merges green.
- **Hermes text rendering of Arabic-Indic digits and bidi isolates** in share images: covered by the
  re-recorded `rtl` reference on both platforms.
- **Lane time**: seven more flows per platform; mitigated by sharding (A-18).

## Project Structure

### Documentation (this feature)

```text
specs/008-localization/
├── spec.md
├── plan.md              # this file
├── research.md          # §1–§12, A-1..A-23, Delegated reviews
├── data-model.md        # locale definitions, records, map, report
├── quickstart.md        # validation guide
├── contracts/
│   ├── localization-core.md   # core i18n API and behaviour
│   ├── import-and-records.md  # importer, records, scripts, batches
│   ├── strings.md             # keys added/changed, native map summary, translation rules
│   ├── platform-and-ui.md     # app config, adapters, provider, RTL UI, test override, release guard
│   ├── checks.md              # catalogue suite, lint rule, release guard, flows registration
│   └── test-launch.md         # launch argument, Maestro flows
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

New (+) and changed (~) paths; everything else is as 001–007, 009 and 010 left it.

```text
package.json                         ~ expo-localization 58.0.5; devDeps cldr-core/cldr-numbers-full 49.0.0,
                                       opencc-js 1.4.2; i18n:* and golden:display-locales scripts;
                                       i18n:import-display removed
app.config.ts                        ~ expo-localization plugin (supportsRTL, dynamic changes, supportedLocales),
                                       locales (per-tag InfoPlist strings), CFBundleDevelopmentRegion
app/_layout.tsx                      ~ LocalizationProvider at the root
eslint.config.mjs                    ~ local plugin `facebreak` with no-literal-ui-text
eslint-rules/                        + no-literal-ui-text.js, ui-text-allow.json (+ test)
i18n/locales/<tag>.json              + 50 translation records
i18n/glossary.json                   + generated glossary
i18n/native-names.json               + generated evidence list: the 459 native translatable names + commit
                                       (lets native-map tests run in CI without the native checkout)

packages/core/src/i18n/
├── messages.ts                      ~ new keys; Messages with params
├── en.ts                            ~ new English keys (contracts/strings.md)
├── en-results.ts                    ~ regenerated by i18n:import (same content)
├── es-results.ts                    - folded into records/tables
├── locales.ts                       ~ resolveLocale, normalizeTag, messagesFor, localizationFor
├── locale-data.ts                   + generated locale list
├── cldr-data.ts                     + generated CLDR 49 numbers and plural rules
├── tables/                          + generated per-locale tables + index
├── message-format.ts, plural.ts, number.ts, pseudo.ts, bidi.ts, ios-locale-strings.ts   + (+ tests)
├── percent.ts                       ~ table-driven pattern and digits
└── catalogue.check.test.ts          + catalogue suite (core data)
packages/core/src/classifiers/       ~ rules/age.ts (messages), picker.ts (premiumLabel)
packages/core/src/live/pipeline.ts   ~ setLocalization; a11y messages
packages/core/src/still/classify.ts  ~ a11y messages
packages/core/src/settings/          ~ formatNumber, parseLocalizedNumber, plural seconds
packages/core/src/share/snapshot.ts  ~ direction from Localization

src/adapters/locale/                 + device-locales.ts, layout-direction.ts (+ tests);
                                     - decimal-separator.ts
src/adapters/launch-args.ts          ~ locale accepts every tag, pseudo tags and lists
src/ui/localization/                 + LocalizationProvider.tsx, use-localization.ts (+ tests)
src/ui/common/DirectionalIcon.tsx    + (+ test)
src/ui/live/, still/, premium/, settings/, share/
                                     ~ environments read localization from context; LTR image layers;
                                       ResultText alignment; PermissionScreens message; Privacy note;
                                       errors from catalogue only
src/testing/                         ~ test-locale.ts (override + pseudo); + pseudo-locales.ts;
                                       ~ test-diagnostics (locale, dir, gendered)
src/testing-stub/                    ~ test-locale.ts; + pseudo-locales.ts

scripts/i18n/                        + import.ts, android-strings.ts (from import-display), native-map.ts,
                                       build.ts, build-cldr.ts, apply.ts, review.ts, status.ts, glossary.ts,
                                       records.ts, records.check.test.ts, release-rules.ts
                                       (C1/C10/C11 as pure functions, A-26) (+ tests);
                                       ~ __fixtures__/native (more folders, retired and conflict cases);
                                       - import-display.ts
scripts/golden/display-locales.ts    + 003 A-6 goldens; ~ e2e-lines.ts (ja, ar, it entries)
scripts/verify/release-guard/surfaces.json   ~ pseudo-locales surface
scripts/verify/checks/build-{android,ios}.ts ~ assert generated locale lists
scripts/verify/device/android-e2e-driver.ts  ~ `device-setup: app-locales=` header
tests/repo/                          + locale-config.test.ts; ~ e2e-flows.test.ts
e2e/flows/                           + locale-japanese, locale-arabic, locale-pseudo,
                                       locale-portuguese-permission, locale-korean-share-failure,
                                       locale-hebrew-per-app, locale-italian-gender
golden/display/locales/              + core-generated goldens per gendered locale
golden/references/share/*/rtl.png    ~ re-recorded (A-13)
```

**Structure Decision**: keep the single Expo app plus `packages/core`. All language logic extends
003's `packages/core/src/i18n/`; translation data lives in a top-level `i18n/` folder (not bundled)
and reaches the app only through generated core tables; tooling joins 003's `scripts/i18n/`; the UI
gets one provider instead of per-environment `messagesFor` calls; test-only pseudo-locales follow the
`src/testing/` + stub + release-guard pattern. No new native module.

## Implementation notes for tasks

Order that keeps the gate green at each step:
1. Core primitives with tests: `cldr-data` generator + table; `plural`, `number`, table-driven
   `percent` (en/es goldens unchanged); `message-format`, `bidi`, `pseudo`; `Messages` params.
2. Importer: move decoder to `android-strings.ts`; native map (all 459 names classified, reviewed);
   records, build, tables, `locale-data`; fold `es-results`/`ES_SETTINGS`; `resolveLocale` and
   fallback; the catalogue suite's import-data rules (see the note below).
3. Combined messages (age, share header) + rule/picker/a11y refactor; display goldens prove no change.
4. Platform: expo-localization, app config lists + repo test, `LocalizationProvider`, device locales,
   environments from context, pipeline `setLocalization`; launch argument widening; diagnostics.
5. RTL: layout-direction adapter + guard, LTR image layers, `DirectionalIcon`, ResultText alignment,
   share direction; re-record `rtl` share reference (A-13).
6. Lint rule + fixes across `app/` and `src/ui/`; errors audit (FR-024).
7. Translation batches: new keys for all locales; weak-locale gaps; zh-Hans pass; each batch reviewed
   and logged; glossary; then catalogue rules C1, C10, C11 join the suite; production switches from
   the English stub to `resolveLocale`.
8. Pseudo-locales + release-guard surface; 003 A-6 locale goldens; `e2e-lines` entries.
9. Seven Maestro flows; Android per-app setup in the driver; full CI on both platforms; record the run
   in research.md "Validation log".

Note on check order: no check is ever relaxed or skipped. Step 2 lands the catalogue rules that hold
for imported data (C2–C9, C12–C16 in contracts/checks.md). The completeness, review and weak-locale
rules (C1, C10, C11) are added in step 7, in the commit that completes the last translation batch, and
from then on run in every gate. Until then production keeps the English-only locale stub (003 A-5), so
no user-facing build is half translated. Placeholder fallback marks are not used as a stop-gap.

## Complexity Tracking

No constitution violation. Added complexity, justified:

| Addition | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Records + generated tables (two representations) | FR-003/FR-007/FR-023 need origin, native evidence and review per entry; the bundle must not carry them | One TS file per locale with metadata bloats the bundle; values-only loses traceability |
| Own message formatter and plural evaluator | FR-014/FR-035: identical output on Node and Hermes, no `Intl` | FormatJS needs `Intl` polyfills and still differs per platform |
| Generated CLDR table | FR-012/FR-013: 51 locales' patterns and digits must be exact and reviewable | Hand-typed patterns are error-prone; `Intl` diverges (003 §3) |
| Direction reload with guard | FR-016 + spec Assumption: direction follows the app language, which only the JS resolver knows | System direction is wrong when the first supported language differs from the system's |
| Custom ESLint rule | FR-031 with RN-specific props and an allow list | `eslint-plugin-i18next` is noisy for RN and harder to tune/test |
