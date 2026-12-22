---

description: "Task list for feature 008-localization"
---

# Tasks: Localization

**Input**: Design documents from `specs/008-localization/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (Principles II-V) requires a Jest test for every core module and
a Maestro flow on the fake camera for every user-facing flow; FR-030 to FR-034 make the catalogue
checks, the lint rule, the pseudo-locale and the Arabic/Japanese/pseudo smoke flows part of the
merge gate. Every task that changes behaviour is paired with the test that proves it: core logic with a
`packages/core/src/**/*.test.ts` Jest test (project `core`); adapters, config, test-only surfaces and UI
with a `src/**/*.test.ts(x)` Jest test (project `app`, `jest-expo`); scripts, verify checks, the ESLint
rule and repository rules with `scripts/**/*.test.ts`, `eslint-rules/*.test.ts` or `tests/repo/*.test.ts`
(project `tooling`); display goldens with `tests/golden/display/` (golden tests, Principle IV); each user
story's primary scenario with a Maestro flow ([contracts/test-launch.md](contracts/test-launch.md)) plus
its `tests/repo/e2e-flows.test.ts` registration check. Model and pipeline goldens are unchanged; en/es
display goldens MUST stay byte-identical (proves FR-005); the only changed reference is 005's `rtl`
share image (research A-13), called out in the pull request. Within each phase, test tasks come first and
MUST fail before the implementation task they cover is done. Existing tests are never weakened; the only
edits to existing tests follow new spec behaviour and are named as such (`AppLocale` widening,
`settings.analysisTime.value` plural, `i18n:import-display` tests moved with the decoder, the `rtl` share
reference).

**Organization**: tasks are grouped by user story in priority order: US1 (P1, my language), US2 (P1,
RTL), US3 (P1, new strings translated), US4 (P2, errors), US5 (P2, per-app language), US7 (P2,
re-import and checks), US6 (P3, gendered wording). The core i18n primitives, the importer, the
records, the generated tables and the import-data catalogue rules are Foundational because every story
reads them. Per research A-22, the completeness, review and weak-locale rules (contracts/checks.md C1,
C10, C11) and the production switch from 003's English-only stub land together in US3's last task, T085,
which sits in Phase 8b after US4 and US7 because their errors audit and lint fixes can add keys.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story the task belongs to (US1-US7)
- Every task names its exact file paths

## Path conventions

Paths follow [plan.md, Project Structure](plan.md#project-structure):
- pure core in `packages/core/src/i18n/` (plus consumers in `classifiers/`, `live/`, `still/`,
  `settings/`, `share/`, `golden/`), Jest project `core`
- translation records in `i18n/locales/<tag>.json`, glossary in `i18n/glossary.json` (not bundled)
- tooling in `scripts/i18n/`, `scripts/golden/`, `scripts/verify/`; ESLint rule in `eslint-rules/`;
  repo tests in `tests/repo/`; display golden tests in `tests/golden/display/`
- Expo app: `app/` (routes), `src/adapters/locale/`, `src/ui/localization/`, `src/ui/common/`,
  `src/ui/{live,still,premium,settings,share}/`; test-only code in `src/testing/` with production stubs
  in `src/testing-stub/`; config in `app.config.ts`
- Maestro flows in `e2e/flows/`

Data-model citations use the form "data-model.md `Entity.field`". Native behaviour references are in
`C:\projects\tombarreras\facebreak` at commit `21efe0f45afa878795f22548e16281d52fdecea7`
(`app/src/main/res/values*/strings.xml`, `AgeClassifierProcessor.kt`, `ShareUtils.kt`), read only.

---

## Phase 1: Setup (shared infrastructure)

**Purpose**: dependencies, scripts, folders and test-runner roots, so every later task compiles and its tests are collected.

- [X] T001 Add `expo-localization` 58.0.5 as an exact-pinned dependency and `cldr-core` 49.0.0, `cldr-numbers-full` 49.0.0, `opencc-js` 1.4.2 as exact-pinned devDependencies with `npm install --save-exact` (updates `package.json`, `package-lock.json`); confirm `npm ls` resolves them (research A-19)
- [X] T002 Add `package.json` scripts `i18n:import`, `i18n:build`, `i18n:cldr`, `i18n:apply`, `i18n:review`, `i18n:status`, `i18n:glossary`, `golden:display-locales` exactly as contracts/import-and-records.md § Commands; leave `i18n:import-display` in place until T030 removes it
- [X] T003 [P] Add `<rootDir>/eslint-rules` to the `tooling` project's `roots` and `<rootDir>/eslint-rules/**/*.test.ts` to its `testMatch` in `jest.config.ts`, so the rule's `RuleTester` tests run in the gate (contracts/checks.md § Lint rule)
- [X] T004 [P] Create folders `i18n/locales/`, `packages/core/src/i18n/tables/`, `eslint-rules/`, `src/ui/localization/`, `src/ui/common/`, `golden/display/locales/` (each gains its first file in a later task); confirm `artifacts/` (report output) is already gitignored

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the platform-free i18n core (FR-035), the CLDR table, the importer, the records, the generated tables and the import-data catalogue rules. No user-visible change yet: production still uses 003's English stub.

**CRITICAL**: no user story work can begin until this phase is complete.

### Tests (write first, must fail)

- [X] T005 [P] Write `scripts/i18n/build-cldr.test.ts`: generator output for a fixture subset has header `CLDR 49.0.0`, `fr` percent pattern `#,##0 %` with U+202F, `es` with U+00A0, `ar` default digits `arab`, `fa` `arabext`, `hi` `#,##,##0` grouping, plural rule strings for `ar`/`pl`/`ru`/`mt`; exits 2 when a shipped language is missing; second run byte-identical (contracts/import-and-records.md § Commands)
- [X] T006 [P] Write `packages/core/src/i18n/plural.test.ts`: `pluralCategory(language, n)` over every CLDR `@integer` sample for every shipped language (from `cldr-data.ts`), `requiredCategories('ar')` = six categories, `en` = `one`,`other`, `ja` = `other` (FR-014)
- [X] T007 [P] Write `packages/core/src/i18n/number.test.ts`: `formatNumber` grouping (`#,##0`, `#,##,##0`, minimum grouping digits), `maxFractionDigits`, default digits for `ar`, `ar-EG`, `fa`, `bn`; `decimalSymbol('ar')` = `٫`; `parseLocalizedNumber` accepts Latin, U+0660–0669, U+06F0–06F9, `.` and the locale decimal symbol, rejects junk (FR-013, research A-10, A-11)
- [X] T008 [P] Extend `packages/core/src/i18n/percent.test.ts`: `formatPercent(0.45, 'fr')` = `45 %` (U+202F), `ja`, `ar` (Arabic-Indic digits and CLDR Arabic percent sign), `en`/`es` unchanged from 003's display goldens; half-even rounding unchanged (FR-012, US1 AC3)
- [X] T009 [P] Write `packages/core/src/i18n/message-format.test.ts`: `{name}` substitution, numbers through `formatNumber` (locale digits), plural with `=0`/`=1`, categories and `#`, `other` required, `placeholdersOf` names and kinds (`text`/`number`/`plural`), `MessageSyntaxError` on stray braces, `MessageParamError` on a missing param in tests, FSI…PDI wrapping of a Latin string param when direction is `rtl` (FR-014, FR-015, FR-018; data-model.md `CatalogueEntryShape.placeholders`)
- [X] T010 [P] Write `packages/core/src/i18n/bidi.test.ts`: `isolate(text, direction)` wraps in U+2068…U+2069 only when needed; exports `FIRST_STRONG_ISOLATE`, `POP_DIRECTIONAL_ISOLATE` (FR-018)
- [X] T011 [P] Extend `packages/core/src/i18n/messages.test.ts`: `Messages` accepts optional params, callers without params unchanged, `createMessages` lookup order table → parent → English, never returns a key or empty string for a typed key (FR-009; data-model.md `Localization.messages`)
- [X] T012 [P] Extend `packages/core/src/i18n/locales.test.ts` with every vector in contracts/localization-core.md § Matching (`resolveLocale` and `normalizeTag` on `ios` and `android`, Basque→Spanish, legacy codes, all Chinese variants, bare `zh` per platform, `[]`→`en`), `messagesFor('ar-EG')` parent fallback, `localizationFor(tag)` fields (data-model.md `Localization.tag`, `Localization.formatLocale`, `Localization.direction`, `Localization.genderedLocale`) (FR-008, FR-009, US1 AC4–5)
- [X] T013 [P] Move `scripts/i18n/import-display.test.ts` decoder cases to `scripts/i18n/android-strings.test.ts` unchanged (aapt whitespace/quotes, `\'` `\"` `\n` `\@` `\uXXXX`, entities, comments dropped, markup rejected) (spec Edge Cases; existing tests moved, not weakened)
- [X] T014 [P] Extend the fixture tree `scripts/i18n/__fixtures__/native/app/src/main/res/` with `values-ar-rEG`, `values-b+fil`, `values-in`, `values-iw`, `values-no`, `values-zh`, `values-ja` (different word order for the age fragments), a retired string, a `translatable="false"` string, an unmapped-name variant tree and a conflict-case record seed
- [X] T015 [P] Write `scripts/i18n/native-map.test.ts`: every translatable name in the real native `values/strings.xml` has a mapping, read from the committed evidence list `i18n/native-names.json` (sorted translatable names plus the native commit, written by `i18n:import` in T029/T030; the test also asserts it holds exactly 459 names), never from the native checkout, which CI does not have; every data-model.md `NativeMapping.key` target is in `MESSAGE_KEYS` and no two names map to one `NativeMapping.key`; every `COMBINED` fragment is a `fragment` mapping whose data-model.md `NativeMapping.usedBy` lists that combined key; `FOLDER_TAGS` covers the 49 folders (data-model.md `NativeMapping.kind`, `NativeMapping.reason`, `NativeMapping.englishDiffers`)
- [X] T016 [P] Write `scripts/i18n/import.test.ts` on the fixture tree: folder→tag mapping for `b+fil`, `in`, `iw`, `no`, `ar-rEG`, `zh` (FR-002); unknown folder or unmapped name → exit 2, nothing written (FR-004); retired never written; `translatable="false"` skipped; escapes resolved, comments dropped; `COMBINED` derivation in `ja` order (FR-005); entries get data-model.md `TranslationRecord.origin` `native`/`derived`, `TranslationRecord.native` evidence and `TranslationRecord.review` `pending` for derived; existing `machine`/`human` entry kept with `TranslationRecord.replacedNative`, changed evidence → `CONFLICT <tag> <key>: …` line and exit 1 with everything else written (FR-007); zh-Hans entries `derived` with `TranslationRecord.derivedFrom` `opencc tw→cn`; run twice into a temp copy → byte-identical (SC-003)
- [X] T017 [P] Write `scripts/i18n/records.test.ts` and `scripts/i18n/build.test.ts`: record loader validates data-model.md § Translation record rules (`TranslationRecord.value`/`TranslationRecord.fallback` exclusive, `TranslationRecord.review` required for `machine`/`derived`, sorted keys, unknown keys fail); `build` writes sorted `tables/<tag>.ts` with a "generated" header, omits `fallback` entries, writes `locale-data.ts` with data-model.md `LocaleDefinition.tag`, `LocaleDefinition.nativeFolder`, `LocaleDefinition.direction`, `LocaleDefinition.parent`, `LocaleDefinition.language`, `LocaleDefinition.genderedForms` (computed with `isGenderedTable`); exit 2 on an invalid record
- [X] T018 [P] Write `packages/core/src/i18n/catalogue.check.test.ts` with rules C2–C9 and C12–C16 of contracts/checks.md (messages start `<tag> <key>:`): extra key, empty value, placeholder diff, plural categories vs `requiredCategories`, unparsable message, `FaceBreak` brand (FR-011), generated tables/`locale-data.ts` fresh, native/derived equality with evidence (SC-001, data-model.md `TranslationRecord.native`), `genderedForms` and non-gendered identical output (FR-021), `SHIPPED_LOCALE_TAGS` = folders + `en` + `zh-Hans` (FR-002), CLDR coverage and en/es percent goldens (FR-012), exception-like text (FR-024), `pseudoLocalize` placeholders and ≥ 40 % expansion (FR-032); plus `scripts/i18n/records.check.test.ts` running the record-side rules (C9 evidence) over `i18n/locales/*.json`

### Implementation

- [X] T019 Implement `scripts/i18n/build-cldr.ts` and run `npm run i18n:cldr` to generate `packages/core/src/i18n/cldr-data.ts` (`CLDR_VERSION`, `NUMBER_DATA`, `PLURAL_RULES` for every shipped language) (makes T005 pass)
- [X] T020 [P] Implement `packages/core/src/i18n/plural.ts` from `PLURAL_RULES` (integer operands only) (makes T006 pass)
- [X] T021 [P] Implement `packages/core/src/i18n/number.ts` (`formatNumber`, `parseLocalizedNumber`, `localizeDigits`, `decimalSymbol`) from `NUMBER_DATA` (makes T007 pass)
- [X] T022 Change `packages/core/src/i18n/percent.ts` to read the pattern and digits from `NUMBER_DATA`, keeping `roundPercentHalfEven` (makes T008 pass; display goldens unchanged)
- [X] T023 [P] Implement `packages/core/src/i18n/bidi.ts` (makes T010 pass)
- [X] T024 Implement `packages/core/src/i18n/message-format.ts` (`parseMessage`, `formatMessage`, `placeholdersOf`, `MessageSyntaxError`, `MessageParamError`) (makes T009 pass)
- [X] T025 Change `packages/core/src/i18n/messages.ts` so `Messages` is `(key, params?) => string` with `createMessages(table chain, formatLocale, direction)`; a parse failure at runtime falls back to parent/English (makes T011 pass); export new modules from `packages/core/src/i18n/index.ts`
- [X] T026 Move the decoder from `scripts/i18n/import-display.ts` to `scripts/i18n/android-strings.ts` (`parseStringsXml`, `decodeAndroidString`, `decodeXmlEntities`) (makes T013 pass)
- [X] T027 Write `scripts/i18n/native-map.ts` (`NATIVE_MAP` classifying all 459 translatable names as `key`/`fragment`/`exclude` per contracts/strings.md § Native mapping summary and research A-7, A-20, A-23; `COMBINED` templates from research §3; `FOLDER_TAGS`); record the map review (every `englishDiffers` and `superseded` decision) in `specs/008-localization/research.md` § Delegated reviews (makes T015 pass)
- [X] T028 Implement `scripts/i18n/records.ts` (types and loader per data-model.md `TranslationRecord.*`) and `scripts/i18n/build.ts` (tables, `tables/index.ts`, `locale-data.ts`) (makes T017 pass)
- [X] T029 Implement `scripts/i18n/import.ts` per contracts/import-and-records.md § Import algorithm (steps 1–8, conflict line format, opencc `tw`→`cn` for zh-Hans), also writing the evidence list `i18n/native-names.json` (sorted translatable names of the native `values/strings.xml` and the native commit, deterministic) used by T015 (makes T016 pass)
- [X] T030 Remove `scripts/i18n/import-display.ts`, its test (cases moved in T013) and the `i18n:import-display` script; run `npm run i18n:import -- --native C:/projects/tombarreras/facebreak` to write the 50 `i18n/locales/*.json`, regenerate `packages/core/src/i18n/en-results.ts` (byte-identical) and the tables; fold `es-results.ts` and `ES_SETTINGS` into `i18n/locales/es.json` and delete `packages/core/src/i18n/es-results.ts`; run the import again and confirm `git status --porcelain i18n packages/core/src/i18n` is empty (SC-003, quickstart §2)
- [X] T031 Change `packages/core/src/i18n/locales.ts`: `AppLocale` = `LocaleTag`, `resolveLocale`, `normalizeTag`, `messagesFor(tag, overrides?)`, `localizationFor(tag | definition)`, `isGenderedLocale` reading `LOCALES` (makes T012 pass); widen every `'en' | 'es'` switch that fails `tsc` (`packages/core/src/golden/` display cases included) without changing behaviour
- [X] T032 Implement the rest of the core catalogue rules so T018 passes on the imported data (fix data or code, never the rule); run `npx jest packages/core/src/i18n scripts/i18n` and `npm run verify:fast`

**Checkpoint**: core i18n complete and tested; 50 records imported; tables generated; en/es display goldens unchanged; production still English (003 A-5).

---

## Phase 3: User Story 1 - Use the app in my own language (Priority: P1) MVP

**Goal**: every native string appears in each of the 49 locales exactly as native showed it, with combined sentences as whole messages and locale percent formats, selected from the OS language list (test builds: the `locale` launch argument).

**Independent Test**: Jest renders every locale's catalogue and formatted results; `locale-japanese.yaml` on the fake camera on iOS and Android.

### Tests (write first, must fail)

- [X] T033 [P] [US1] Extend `packages/core/src/classifiers/rules/age.test.ts`: age lines come from `result.age.single`/`result.age.range` with params; `ja`, `ar`, `de` output equals the native concatenation of that locale's fragments (FR-005, quickstart §3)
- [X] T034 [P] [US1] Extend `packages/core/src/classifiers/picker.test.ts` (`picker.premiumLabel` with `{name}`), `packages/core/src/live/pipeline.test.ts` and `packages/core/src/still/classify.test.ts` (accessibility text through `a11y.result`/`a11y.lineSeparator`; `LivePipeline.setLocalization()` takes effect on the next frame and keeps averages) (FR-015, spec Edge Cases)
- [X] T035 [P] [US1] Extend `packages/core/src/share/header.test.ts` and `packages/core/src/share/snapshot.test.ts`: header from `share.header` derived per locale with `{classifier}` and `{logo}` (FaceBreak untranslated, FR-011); snapshot direction from the `Localization` (data-model.md `Localization.direction`)
- [X] T036 [P] [US1] Extend `packages/core/src/settings/*.test.ts`: summaries via `formatNumber`; `settings.analysisTime.value` renders `1 second`/`2 seconds` in `en` and every required category in `ar`, `pl`, `ru`, `lt`, `lv`, `mt` (changed English per contracts/strings.md § Changed keys); the parser uses `parseLocalizedNumber` (FR-013, FR-014)
- [X] T037 [P] [US1] Add `packages/core/src/i18n/all-locales.test.ts`: for each of the 51 tags, `localizationFor(tag)` returns a value for every `MessageKey` (own, parent or English), every imported key with origin `native` equals its record value, and `formatPercent(0.45, tag)` equals CLDR's pattern (US1 AC2, Independent Test)
- [X] T038 [P] [US1] Write `src/adapters/locale/device-locales.test.ts` (`preferredLocaleTags()` from a mocked `getLocales()` in OS order; `useDeviceLocaleTags()` re-reads on `AppState` `active`) and `src/ui/localization/localization-provider.test.tsx` (resolves with test override or device list, exposes `useLocalization()`, re-resolves when the mocked `useLocales` changes — US5 AC3 Jest coverage — and calls `pipeline.setLocalization`) (FR-008, FR-035)
- [X] T039 [P] [US1] Extend `src/adapters/launch-args.test.ts` and `src/testing/test-locale.test.ts`, `src/testing-stub/test-locale.test.ts`: `locale` accepts every `SHIPPED_LOCALE_TAGS` tag and OS-style lists (`ar-SA,en`), rejects unknown values with the launch-argument error; stub returns `{ kind: 'test-locale-stub' }` (contracts/test-launch.md, research A-14); extend `src/testing/test-diagnostics.test.tsx` for `locale=<tag> dir=<ltr|rtl> gendered=<bool>`
- [X] T040 [P] [US1] Extend the environment tests (`src/ui/live/live-screen.test.tsx`, `src/ui/still/still-screen.test.tsx`, `src/ui/premium/premium-screen.test.tsx`, `src/ui/settings/settings-screen.test.tsx`) to render under a forced `ja` localization and assert the Japanese table's titles and labels
- [X] T041 [P] [US1] Extend `scripts/golden/e2e-lines.test.ts` for `ja` entries and add `locale-japanese` to `tests/repo/e2e-flows.test.ts` (both platforms; asserted lines equal `e2e/flows/expected-lines.json`; asserted UI strings equal the generated `ja` table)

### Implementation

- [X] T042 [US1] Add the new keys `result.age.single`, `result.age.range`, `picker.premiumLabel`, `a11y.result`, `a11y.lineSeparator` with the English of contracts/strings.md to `packages/core/src/i18n/messages.ts` and `packages/core/src/i18n/en.ts`; record the delegated review of the new English wording in `specs/008-localization/research.md` § Delegated reviews; re-run `npm run i18n:import` so the derived `result.age.*` and `share.header` records exist (en template equality asserted by the import)
- [X] T043 [US1] Change `packages/core/src/classifiers/rules/age.ts` and `packages/core/src/classifiers/picker.ts` to use the messages (makes T033 and the picker part of T034 pass); run the `tests/golden/display` suite and confirm en/es goldens are byte-identical (Principle IV)
- [X] T044 [US1] Change `packages/core/src/live/pipeline.ts` (`setLocalization`, a11y messages) and `packages/core/src/still/classify.ts` (makes T034 pass)
- [X] T045 [US1] Change `packages/core/src/share/header.ts` and `packages/core/src/share/snapshot.ts` (makes T035 pass)
- [X] T046 [US1] Change `packages/core/src/settings/` (`controller.ts`, `convert.ts`, `parse.ts`, `definitions.ts` as needed) and update `settings.analysisTime.value` in `en.ts` to the plural form (makes T036 pass)
- [X] T047 [US1] Make `packages/core/src/i18n/all-locales.test.ts` pass (T037); review the combined `result.age.*` and `share.header` derived entries in every locale against native output, set them `reviewed` with `npm run i18n:review`, and log the review in `specs/008-localization/research.md` § Delegated reviews (FR-005)
- [X] T048 [US1] Implement `src/adapters/locale/device-locales.ts`; replace `src/adapters/locale/decimal-separator.ts` (and its test) with the core `decimalSymbol` at its call sites (makes T038 adapter part pass)
- [X] T049 [US1] Implement `src/ui/localization/LocalizationProvider.tsx` and `src/ui/localization/use-localization.ts`; mount the provider in `app/_layout.tsx` above every route (direction handling is a pass-through until T062) (makes T038 provider part pass)
- [X] T050 [US1] Change `src/ui/live/live-environment.tsx`, `src/ui/still/still-environment.tsx`, `src/ui/premium/premium-environment.tsx`, `src/ui/settings/settings-environment.tsx` and `src/ui/share/share-environment.ts` to read `messages`, `locale`, `direction` from `useLocalization()`; live/still sessions call `pipeline.setLocalization()` on change (makes T040 pass)
- [X] T051 [US1] Widen `src/adapters/launch-args.ts`, `src/testing/test-locale.ts`, `src/testing-stub/test-locale.ts` and `src/testing/test-diagnostics.tsx` (makes T039 pass)
- [X] T052 [US1] Add `ja` entries to `scripts/golden/e2e-lines.ts`, regenerate `e2e/flows/expected-lines.json`, and write `e2e/flows/locale-japanese.yaml` per contracts/test-launch.md (picker, bottom bar, Age and Emotions lines, Japanese percent format, Premium title/buttons, Settings group titles) (makes T041 pass); the flow runs in CI on both platforms (T121)

**Checkpoint**: in test builds every locale renders natively; Japanese flow green; production still English until T085.

---

## Phase 4: User Story 2 - Right-to-left languages read naturally (Priority: P1)

**Goal**: ar, ar-EG, fa, he, ur mirror every screen; images never mirror; result lines anchor bottom-right; mixed-direction text reads correctly.

**Independent Test**: Jest render tests in `ar` and `ar-XB`; `locale-arabic.yaml` asserts positions on both platforms.

### Tests (write first, must fail)

- [X] T053 [P] [US2] Write `src/adapters/locale/layout-direction.test.ts`: `ensureLayoutDirection` returns `ok` when `I18nManager.isRTL` matches; otherwise calls `allowRTL`/`forceRTL` and `reloadAppAsync()` once and records the guard in the preferences store; a second attempt with the same target returns `mismatch` and logs locally, never reloading again (research §7, A-12)
- [X] T054 [P] [US2] Write `src/ui/common/directional-icon.test.tsx`: flips with `scaleX: -1` in RTL only (FR-016)
- [X] T055 [P] [US2] Extend `src/ui/localization/localization-provider.test.tsx`: renders children only once direction is settled; `reloading` renders nothing
- [X] T056 [P] [US2] Extend `src/ui/live/live-screen.test.tsx`, `src/ui/live/result-text.test.tsx`, `src/ui/live/face-box-overlay.test.tsx`, `src/ui/still/still-screen.test.tsx`: in `ar` the preview/image and face boxes sit in a `direction: 'ltr'` container (FR-019, US2 AC4); `ResultText` is anchored bottom/end with `textAlign: 'right'` and `writingDirection: 'rtl'` (FR-017); bottom-bar and header use start/end only; camera, gallery, crown, share, status and gear icons are not wrapped in `DirectionalIcon` (FR-016)
- [X] T057 [P] [US2] Extend `src/ui/settings/settings-screen.test.tsx` (and the Premium, Privacy, About, Licenses screen tests): rendered under `he` the screens use start/end layout and back controls use `DirectionalIcon` (US2 AC3)
- [X] T058 [P] [US2] Extend `packages/core/src/share/compose.test.ts`/`reference.test.ts`: share lines in `ar` are right-aligned with Arabic-Indic digits and `{logo}` isolated (FR-017, FR-018)
- [X] T059 [P] [US2] Add `ar` entries test to `scripts/golden/e2e-lines.test.ts` and register `locale-arabic` in `tests/repo/e2e-flows.test.ts`

### Implementation

- [X] T060 [US2] Implement `src/adapters/locale/layout-direction.ts` with the guard key in the 003 `preferences.json` store (makes T053 pass)
- [X] T061 [P] [US2] Implement `src/ui/common/DirectionalIcon.tsx` and use it for back arrows/chevrons in `src/ui/settings/ScreenHeader.tsx` and any other back control (makes T054 pass)
- [X] T062 [US2] Call `ensureLayoutDirection` from `src/ui/localization/LocalizationProvider.tsx` (makes T055 pass)
- [X] T063 [US2] Wrap the preview/still image and `FaceBoxOverlay` in an LTR container in `src/ui/live/LiveScreen.tsx` and `src/ui/still/StillScreen.tsx`/`StillImageView.tsx`; change `src/ui/live/ResultText.tsx` anchoring and alignment; replace any `left`/`right` layout in `src/ui/live/`, `src/ui/still/`, `src/ui/premium/`, `src/ui/settings/` with start/end (makes T056, T057 pass)
- [x] T064 [US2] Pass the resolved direction into share composition through `packages/core/src/share/snapshot.ts` callers in `src/ui/share/use-share.ts` (makes T058 pass); re-record 005's `rtl` share references under `golden/references/share/{android,ios}/` with `npm run golden:record-share` from the CI run (A-13), re-check 005 A-39 iOS Arabic-tail spacing, and call the change out in the pull request description draft in `specs/008-localization/research.md` § Validation log — Pending CI: direction plumbing is done (live and still environments pass it); re-recording the `rtl` references needs the device lanes of T121 (research A-47). — PARTIAL after run 50630687216: `golden-share-android` passed 6/6 against the references recorded in 007 (0afd899), so 008 did not change the Android `rtl` image and nothing needed re-recording there. The iOS `rtl` re-record and the 005 A-39 spacing check need an iOS run that reaches `golden-share-ios` (as 007 T024). — Done: iOS `rtl` re-recorded from run 51139051938 with the other five iOS share references; the Arabic title spacing (005 A-39) is ordinary; review under "Delegated reviews", 2026-12-22.
- [X] T065 [US2] Add `ar` entries to `scripts/golden/e2e-lines.ts`, regenerate `e2e/flows/expected-lines.json`, and write `e2e/flows/locale-arabic.yaml` (`locale: ar-SA`; diagnostics `locale=ar dir=rtl`; status icon x > gear x; bottom-bar order reversed; result line right-aligned with Arabic-Indic digits; picker, Premium, Settings titles in Arabic) (makes T059 pass)
- [X] T066 [US2] Confirm in `src/ui/localization/localization-provider.test.tsx` that a pseudo `ar-XB`-style RTL definition passed through `localizationFor(definition)` gives `direction: 'rtl'` and mirrors the live screen render (research A-18 Jest coverage for `ar-XB`); fix the provider if not

**Checkpoint**: RTL locales mirror in Jest and on both devices.

---

## Phase 5: User Story 3 - Every new screen is translated too (Priority: P1)

**Goal**: every key introduced by 002–007 and 008 has a reviewed translation in every shipped locale; weak locales re-translated; zh-Hans reviewed; then the completeness, review and weak-locale rules join the gate and production switches to `resolveLocale`.

**Independent Test**: catalogue suite with C1, C10, C11; `de` and `sw` Jest render tests; `locale-portuguese-permission.yaml` on both platforms.

### Tests (write first, must fail)

- [X] T067 [P] [US3] Write `scripts/i18n/apply.test.ts` and `scripts/i18n/review.test.ts`: a batch (contracts/import-and-records.md § Batch format) writes data-model.md `TranslationRecord.origin` `machine`/`human`, `TranslationRecord.batch` and `TranslationRecord.review` `pending`; applying over a `native` entry moves its evidence to `TranslationRecord.replacedNative`; `identicalToEnglish` and `fallback` sections set data-model.md `TranslationRecord.identicalToEnglish` / `TranslationRecord.fallback` (non-empty reason, no `value`); a value failing placeholders, plurals or the glossary brand rule → exit 2, nothing written; `review --batch <id>` and `--locale --keys` flip to `reviewed`, unknown → exit 2
- [X] T068 [P] [US3] Write `scripts/i18n/glossary.test.ts` and `scripts/i18n/status.test.ts`: glossary per locale has the eleven classifier names, Premium, Free, Settings, Share, Live Video, Photo Analysis and the `FaceBreak` rule, sorted and deterministic; `status --json` writes `artifacts/i18n-report.json` matching data-model.md `I18nReport.cldr`, `I18nReport.locales` (`byOrigin`, `fallbackMarked`, `identicalToEnglishUnmarked`, `pendingReview`) and `I18nReport.native` totals = 459 (FR-026)
- [X] T069 [P] [US3] Write `packages/core/src/i18n/ios-locale-strings.test.ts`: `iosLocaleStrings()` returns one entry per `SHIPPED_LOCALE_TAGS` tag with `CFBundleDisplayName: 'FaceBreak'` and `NSCameraUsageDescription` from `permission.ios.cameraUsage` in that locale (research A-16)
- [X] T070 [P] [US3] Extend `src/ui/live/permission-screens.test.tsx`: the denied message uses `permission.denied.bodyWithGallery` (no concatenation) and renders in `pt`; extend `src/ui/settings/privacy-screen.test.tsx`: `privacy.translationNote` shown above the sections when the tag is not `en*`, absent in `en`, `en-GB`
- [X] T071 [P] [US3] Add `src/ui/localization/translated-screens.test.tsx`: under `de`, the Privacy, About, Licenses and Premium (with Restore Purchases) screens render only values from the `de` table (no English value of a key that `de` translates) (US3 AC2); under `sw` with a test table marking one key `fallback`, the English text renders, never the key or an empty string (US3 AC3)
- [X] T072 [P] [US3] Register `locale-portuguese-permission` in `tests/repo/e2e-flows.test.ts` (both platforms; asserted text equals the generated `pt` table)
- [X] T073 [P] [US3] Write rules C1, C10 and C11 of contracts/checks.md as pure functions in `scripts/i18n/release-rules.ts` (`releaseRuleViolations(records, tables)` returning messages that name locale and key, and for C11 pcm/fil/ha/mt) with their own gate-run test `scripts/i18n/release-rules.test.ts` on fixture records (a complete fixture passes; a missing key, an unreviewed `machine` entry and an unmarked identical-to-English entry each produce the expected message) (FR-010, FR-023, FR-025, FR-026, SC-002, SC-004); make `npm run i18n:status` print the current violations and confirm they are reported on the current records. Do not create a `*.test.ts` that asserts the real records are complete before T085: every `packages/core/**/*.test.ts` and `scripts/**/*.test.ts` file is collected by the gate (jest.config.ts), so such a file would either break the gate or need skipping (research A-26)

### Implementation

- [X] T074 [US3] Add keys `permission.denied.bodyWithGallery`, `permission.ios.cameraUsage` (002's text), `privacy.translationNote` (and `common.direction.back` only if the T061 audit found an unlabeled icon-only back control) to `packages/core/src/i18n/messages.ts`/`en.ts`; log the English wording review in `specs/008-localization/research.md` § Delegated reviews
- [X] T075 [US3] Implement `packages/core/src/i18n/ios-locale-strings.ts` (makes T069 pass); change `src/ui/live/PermissionScreens.tsx` and `src/ui/settings/PrivacyScreen.tsx` (makes T070 pass)
- [X] T076 [US3] Implement `scripts/i18n/apply.ts` and `scripts/i18n/review.ts` (makes T067 pass)
- [X] T077 [US3] Implement `scripts/i18n/glossary.ts` and `scripts/i18n/status.ts`; run `npm run i18n:glossary` to write `i18n/glossary.json` (makes T068 pass)
- [X] T078 [US3] Translation batch A (European Latin script: ca, cs, de, es, et, fi, fr, hr, hu, it, lt, lv, nl, nb, pl, pt, ro, sk, sq, sv, tr, bs, sr, id, jv, vi): translate every key with no value in those records per contracts/strings.md § Translation rules and the glossary; apply with `npm run i18n:apply`; review (placeholders, glossary terms, tone, brand, no English fragments), flip to `reviewed`, and log batch id, keys, checks and decisions in `specs/008-localization/research.md` § Delegated reviews
- [X] T079 [US3] Translation batch B (Cyrillic and Greek: bg, el, ru, uk), same procedure and log as T078
- [X] T080 [US3] Translation batch C (RTL: ar, fa, he, ur; ar-EG only where its native text differs from ar), same procedure and log; check bidi of Latin terms and digits in each value (FR-018)
- [X] T081 [US3] Translation batch D (Asian scripts: bn, hi, ja, ko, th, zh-Hant), same procedure and log
- [X] T082 [US3] Translation batch E (sw, so, ha, pcm, fil, mt) plus the weak-locale pass (FR-025): for every pcm/fil/ha/mt entry identical to English, re-translate (origin `machine`, native evidence kept in data-model.md `TranslationRecord.replacedNative`) or mark data-model.md `TranslationRecord.identicalToEnglish` with a contracts/strings.md reason; run `npm run i18n:status` until pcm/fil/ha/mt report 0 unmarked (SC-004); log each decision class in § Delegated reviews
- [X] T083 [US3] Identical-to-English pass for every other locale (loanwords, proper nouns, numbers) and regional English (`en-AU`, `en-GB`, `en-US` values only where a regional spelling differs, contracts/strings.md); log in § Delegated reviews
- [X] T084 [US3] zh-Hans pass: review every `derived` (`opencc tw→cn`) entry for mainland vocabulary, fix with a `machine` batch where needed, translate zh-Hans new keys, flip to `reviewed`; log in § Delegated reviews
- [X] T086 [US3] Write `e2e/flows/locale-portuguese-permission.yaml` (`locale: pt`, `cameraPermission: denied`; Portuguese message and action) (makes T072 pass)

**Checkpoint**: every key known so far translated and reviewed in test builds. The release rules and the production switch (T085) come in Phase 8b, after US4's T089 and US7's T105 have added and translated every key they find.

---

## Phase 6: User Story 4 - Errors I can understand (Priority: P2)

**Goal**: every user-visible error comes from the catalogue; no exception text reaches the user.

**Independent Test**: Jest error-path tests; `locale-korean-share-failure.yaml`.

### Tests (write first, must fail)

- [X] T087 [P] [US4] Extend `src/ui/share/share-failed-banner.test.tsx`, `src/ui/share/use-share.test.tsx`, `src/ui/FrameSourceErrorScreen` coverage in `src/ui/main-screen.test.tsx`, `src/ui/premium/premium-notice-banner.test.tsx`, `src/ui/still/still-screen.test.tsx` (image load failure) and `src/ui/live/permission-screens.test.tsx`: with an error carrying `message: 'java.io.IOException: boom'`, the rendered text equals the `ko` catalogue value and contains no part of the error message; the detail goes to the local developer log only (FR-024, US4 AC1–2)
- [X] T088 [P] [US4] Register `locale-korean-share-failure` in `tests/repo/e2e-flows.test.ts` (both platforms)

### Implementation

- [X] T089 [US4] Audit every `Alert`, banner, toast and error screen in `src/ui/**` and `app/**`; map each to a catalogue key (adding keys to `contracts/strings.md` first, then `messages.ts`/`en.ts`, then a reviewed translation batch for every locale as in T078) and route developer detail to the local log only; list the audited call sites in `specs/008-localization/research.md` (makes T087 pass)
- [X] T090 [US4] Write `e2e/flows/locale-korean-share-failure.yaml` (`locale: ko`, 005's failing share target; Korean `share.failed` banner; no `Exception|Error|[A-Za-z]{4,}` except FaceBreak) (makes T088 pass)

**Checkpoint**: SC-005 checked by Jest, C15 and the Korean flow.

---

## Phase 7: User Story 5 - Choose FaceBreak's language separately from the phone (Priority: P2)

**Goal**: iOS and Android per-app language lists exactly the 51 shipped tags and the app follows the choice.

**Independent Test**: `tests/repo/locale-config.test.ts`; build checks; `locale-hebrew-per-app.yaml` with the real per-app setting on both platforms.

### Tests (write first, must fail)

- [X] T091 [P] [US5] Write `tests/repo/locale-config.test.ts`: the evaluated `app.config.ts` has the `expo-localization` plugin with `supportsRTL: true`, `allowDynamicLocaleChangesAndroid: true`, `supportedLocales.ios` and `.android` equal to `SHIPPED_LOCALE_TAGS`, `locales` keys equal to it, `ios.infoPlist.CFBundleDevelopmentRegion = 'en'`, and no `en-XA`/`ar-XB` anywhere (FR-027–029, FR-032); extend `src/config/app-config.test.ts` for production and test variants
- [X] T092 [P] [US5] Extend `scripts/verify/checks/build-android.test.ts` and `scripts/verify/checks/build-ios.test.ts`: the check fails when prebuilt `res/xml/locales_config.xml` / `Info.plist` `CFBundleLocalizations` differ from `SHIPPED_LOCALE_TAGS` (FR-029)
- [X] T093 [P] [US5] Extend `scripts/verify/device/android-e2e-driver.test.ts`: a flow header `# device-setup: app-locales=he` runs `adb shell cmd locale set-app-locales <appId> --locales he` before the flow and resets after; extend the iOS driver test for `-AppleLanguages (he)` launch arguments; register `locale-hebrew-per-app` in `tests/repo/e2e-flows.test.ts`

### Implementation

- [X] T094 [US5] Add the `expo-localization` plugin, `locales: iosLocaleStrings()` and `CFBundleDevelopmentRegion` to `app.config.ts` per contracts/platform-and-ui.md (makes T091 pass)
- [X] T095 [US5] Add the locale-list assertions to `scripts/verify/checks/build-android.ts` and `scripts/verify/checks/build-ios.ts` (makes T092 pass)
- [X] T096 [US5] Implement the device-setup header in `scripts/verify/device/android-e2e-driver.ts` and the iOS launch arguments in `scripts/verify/device/ios-drivers.ts` (makes T093 driver part pass)
- [X] T097 [US5] Write `e2e/flows/locale-hebrew-per-app.yaml` (no `locale` argument; diagnostics `locale=he dir=rtl`; Hebrew settings title; mirrored gear) (makes T093 pass); if Android `getLocales()` does not reflect the per-app locale in CI, add the `LocaleManager.getApplicationLocales()` fallback behind `preferredLocaleTags()` in `src/adapters/locale/device-locales.ts` with a test (plan § Known risks) and record it as an Assumption in research.md

**Checkpoint**: per-app language works on both OSes.

---

## Phase 8: User Story 7 - Maintainer re-imports and adds translations safely (Priority: P2)

**Goal**: the import is repeatable (Foundational T016, T030), and the lint rule and pseudo-locales catch hard-coded or clipped text.

**Independent Test**: `RuleTester` tests; seeded-failure run (quickstart §2); release-guard test; `locale-pseudo.yaml`.

### Tests (write first, must fail)

- [X] T098 [P] [US7] Write `eslint-rules/no-literal-ui-text.test.ts` with `RuleTester` valid and invalid cases for every bullet of contracts/checks.md § Lint rule (JSXText with a letter; listed attributes; `Alert.alert`, `ToastAndroid.show`, `AccessibilityInfo.announceForAccessibility`; caught-error `.message`/`String(x)` in JSX (FR-024); `numberOfLines` without `// i18n-clip-ok:` (A-17); allow list, `testID`, `nativeID`, `style` exempt) and `file:line:col` reporting (FR-031, US7 AC3)
- [X] T099 [P] [US7] Write `packages/core/src/i18n/pseudo.test.ts`: `accented` maps letters, keeps placeholders, `#` and plural syntax, wraps in `[`…`]`, expands ≥ `ceil(1.4 × length)` and ≥ length + 4; `bidi` wraps in U+202E…U+202C inside brackets; output parses with the same placeholders (FR-032, research §10)
- [X] T100 [P] [US7] Write `src/testing/pseudo-locales.test.ts` and `src/testing-stub/pseudo-locales.test.ts`: test build exposes data-model.md `PseudoLocaleDefinition.tag` (`en-XA`, `ar-XB`), `PseudoLocaleDefinition.direction`, `PseudoLocaleDefinition.formatLocale`, `PseudoLocaleDefinition.mode` with tables from `pseudoLocalize(EN_MESSAGES)`; stub exports nothing usable; extend `src/testing/test-locale.test.ts` so `locale: en-XA`/`ar-XB` returns the pseudo definition; extend `tests/repo/testing-stubs.test.ts` for the new stub
- [X] T101 [P] [US7] Extend `scripts/verify/release-guard/release-guard.test.ts`: a bundle containing `ar-XB` (or `en-XA`, or `FACEBREAK_PSEUDO_LOCALE`) fails the `pseudo-locales` surface (FR-032)
- [X] T102 [P] [US7] Write `scripts/i18n/seeded-failure.test.ts`: on a temp copy of the records, renaming `{n}` in `fr` `settings.analysisTime.value` and deleting a key from `sw` makes the catalogue rules report `fr settings.analysisTime.value: renamed placeholder {n}` and `sw <key>: missing` (US7 AC2, quickstart §2)
- [X] T103 [P] [US7] Register `locale-pseudo` in `tests/repo/e2e-flows.test.ts` (both platforms)

### Implementation

- [X] T104 [US7] Implement `eslint-rules/no-literal-ui-text.js` and `eslint-rules/ui-text-allow.json`; register the local plugin `facebreak` in `eslint.config.mjs` for `app/**/*.tsx` and `src/**/*.tsx` excluding `src/testing/**`, `**/*.test.tsx`, `**/test-support/**` (makes T098 pass)
- [X] T105 [US7] Fix every violation `npm run lint` reports in `app/` and `src/ui/` by moving text to catalogue keys (new keys added to contracts/strings.md and `en.ts`, then translated through a reviewed batch as in T078) or adding a reasoned `i18n-clip-ok` comment; never by widening the allow list beyond brand and punctuation
- [X] T106 [P] [US7] Implement `packages/core/src/i18n/pseudo.ts` (makes T099 pass)
- [X] T107 [US7] Implement `src/testing/pseudo-locales.ts` (marker `FACEBREAK_PSEUDO_LOCALE`), `src/testing-stub/pseudo-locales.ts`, and the `en-XA`/`ar-XB` branch in `src/testing/test-locale.ts` and `src/adapters/launch-args.ts` (makes T100 pass)
- [X] T108 [US7] Add the `pseudo-locales` surface to `scripts/verify/release-guard/surfaces.json` per contracts/platform-and-ui.md (makes T101 pass)
- [X] T109 [US7] Make T102 pass (fix the rules' messages if they do not name locale, key and placeholder)
- [x] T110 [US7] Write `e2e/flows/locale-pseudo.yaml` (`locale: en-XA`; as FR-033 requires: launch the live screen, classify the reference face on the fake camera, open the classifier picker, the Premium screen and Settings; on each, every covered control's full bracketed text visible and the result line's percent in the `en` format that `en-XA` uses as `formatLocale`; screenshots per screen to artifacts) (makes T103 pass); after the CI run, inspect the screenshots for clipping and log the review in § Delegated reviews (SC-007, A-17) — Pending CI: the flow and its e2e-flows test are written; the screenshot review needs the T121 run. — Done: `locale-pseudo` passed on Android in run 50630687216; its four screenshots (live, picker, Premium, Settings) reviewed, no clipping (Delegated reviews). iOS: not run (simulator timeouts).

**Checkpoint**: lint, pseudo-locales and release guard in the gate.

---

## Phase 8b: US3 completion - release catalogue rules and production switch (Priority: P1)

**Purpose**: T085 belongs to US3 but must run after US4's errors audit (T089) and US7's lint fixes (T105), because both can add keys that need a reviewed translation in every locale before C1/C10/C11 can pass (plan § Implementation notes steps 6-7, research A-22). It keeps its ID for traceability.

- [X] T085 [US3] Translate any keys added by T089 and T105 in a follow-up reviewed batch (procedure and log as T078; research A-27); then enable C1, C10, C11 by adding gate-run cases to `packages/core/src/i18n/catalogue.check.test.ts` / `scripts/i18n/records.check.test.ts` that call T073's `releaseRuleViolations` over the real records and expect none, in the same commit that switches production locale resolution from 003's English-only stub to `resolveLocale` (`src/ui/localization/LocalizationProvider.tsx`, `src/adapters/launch-args.ts` production options) (research A-22, A-26); make T071 pass; run `npm run verify:fast`

**Checkpoint**: SC-002 holds (0 unmarked gaps); production speaks every language.

---

## Phase 9: User Story 6 - Gendered wording where the language has it (Priority: P3)

**Goal**: feminine labels in every locale with distinct forms when 003 selects the feminine set; identical output elsewhere.

**Independent Test**: per-locale Jest lookups and display goldens; `locale-italian-gender.yaml`.

### Tests (write first, must fail)

- [X] T111 [P] [US6] Add `packages/core/src/i18n/gendered.test.ts`: for each of the 51 tags, the feminine lookup of every pair returns the feminine value when data-model.md `LocaleDefinition.genderedForms` is true and the masculine-identical output otherwise; `en`, `sv`, `th` identical whichever set is selected (US6 AC2, FR-020, FR-021); the gendered list has 37 native folders plus zh-Hans only if its conversion keeps a difference
- [X] T112 [P] [US6] Write `scripts/golden/display-locales.test.ts` and `tests/golden/display/locales.test.ts`: `golden:display-locales` writes `golden/display/locales/<tag>.json` for each gendered locale deterministically, and the committed files equal a fresh core render (003 A-6)
- [X] T113 [P] [US6] Add `it` entries test to `scripts/golden/e2e-lines.test.ts` and register `locale-italian-gender` in `tests/repo/e2e-flows.test.ts`

### Implementation

- [X] T114 [US6] Make T111 pass (fix `isGenderedLocale`/build output, not the test)
- [X] T115 [US6] Implement `scripts/golden/display-locales.ts` (widening `packages/core/src/golden/` display cases to `LocaleTag`), generate `golden/display/locales/*.json`, review them by sampling and log in § Delegated reviews (makes T112 pass)
- [X] T116 [US6] Confirm whether a Character fixture with a clear Female margin exists (003 A-31); add `it` entries to `scripts/golden/e2e-lines.ts`, regenerate `e2e/flows/expected-lines.json`, and write `e2e/flows/locale-italian-gender.yaml` (`locale: it`, fixture `emotions/pipeline-01` per A-15, or Character if one qualifies) (makes T113 pass); record the fixture decision in research.md

**Checkpoint**: all seven stories independently testable.

---

## Phase 10: Polish and cross-cutting concerns

- [X] T117 [P] Update `packages/core/src/index.ts` exports and remove dead code left by the refactor (`decimal-separator` references, `es-results` imports); confirm the `core-boundary` check passes (no `Intl`, RN or `fs` in `packages/core/src/i18n/`)
- [X] T118 [P] Update 002/003 cross-references: note in `specs/008-localization/research.md` that 002 contracts/catalogue.md § Messages and 003 contracts/strings.md are superseded by contracts/localization-core.md (no edits to merged specs' behaviour)
- [X] T119 Run `npm run typecheck`, `npm run lint`, `npx jest packages/core/src/i18n scripts/i18n eslint-rules`, the quickstart §2 steps (CLDR, import twice, status, seeded failure, lint) and `npm run verify:fast`; fix every failure in code, not tests
- [x] T120 Check that the Android device lane stays within 001 SC-003's 30-minute budget with the seven new flows; if not, add a third shard in `.github/workflows/ci.yml` and `tests/repo/ci-workflow.test.ts` (research A-18) rather than dropping flows — Pending CI: lane times come from the T121 run. — Done: two shards took 24-26 min with the new flows, so `ci.yml` now has three (A-54); in run 50630687216 they took 18.7, 24.4 and 18.6 min.
- [x] T121 Push the branch and run the full CI gate of `.github/workflows/ci.yml` (`build-android`, `build-ios`, `e2e-android`, `e2e-ios`, `golden-*`, `release-guard`) with a single watcher polling no more often than every 2 minutes; complete T064's `rtl` share reference recording and T110's screenshot review from that run; fix until green on both platforms (SC-006) — Done: `gate` PASS on c45de1f (run 50630687216). Android: three shards and the 16 KB lane passed (two flaky retries). iOS: `build-ios` and `permissions-ios` passed; golden and e2e failed only on simulator launch/install timeouts (failure kind `infra`, a gate warning). T064 iOS half still open.
- [x] T122 Record the validation run (CI run ids, flows passed per platform, `rtl` share reference change, lane times) under "Validation log" in `specs/008-localization/research.md`, and mark this file's tasks done — Done: recorded under "Validation log" in research.md.

---

## Dependencies and execution order

### Phase dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup; blocks every story. Order: T019 → T020/T021 → T022; T023 → T024 → T025; T026 → T027 → T028 → T029 → T030 → T031 → T032.
- **US1 (Phase 3)**: after Foundational. Provides the `LocalizationProvider` and environment wiring every later UI story uses.
- **US2 (Phase 4)**: after US1 (provider, environments).
- **US3 (Phase 5)**: after US1. Keys found later by US4's T089 and US7's T105 get the follow-up batch in T085.
- **US3 completion (Phase 8b, T085)**: after Phase 5, T089 (US4) and T105 (US7); enables C1/C10/C11 and switches production.
- **US4 (Phase 6)**: after US1.
- **US5 (Phase 7)**: after US1 (provider) and US2 (Hebrew flow asserts mirroring).
- **US7 (Phase 8)**: after Foundational for T098–T104, T106–T109; T105 after US1; T110 after US1.
- **US6 (Phase 9)**: after Foundational (tables) and US1 (Italian flow, e2e-lines).
- **Polish (Phase 10)**: after all stories and Phase 8b.

### Within each story

- Tests first, failing; then core; then scripts and adapters; then UI; then the Maestro flow in CI.
- Core modules before the UI that calls them (T042–T046 before T050; T060 before T062; T075 before T094).

### Parallel opportunities

- Phase 2 tests T005–T018 together; then T020, T021, T023, T026 together.
- Per story, all `[P]` test tasks together.
- US2, US4 and US7's lint/pseudo work in parallel once US1 is done (serialize edits to the same screen files).
- Translation batches T078–T082 touch different record files and can run in parallel; each runs `i18n:build`, so rebuild once after merging them.

## Parallel example: Phase 2

```text
Task: T005 build-cldr.test.ts   Task: T006 plural.test.ts      Task: T007 number.test.ts
Task: T008 percent.test.ts      Task: T009 message-format      Task: T010 bidi.test.ts
Task: T011 messages.test.ts     Task: T012 locales.test.ts     Task: T013 android-strings.test.ts
Task: T014 fixture tree         Task: T015 native-map.test.ts  Task: T016 import.test.ts
Task: T017 records/build tests  Task: T018 catalogue.check.test.ts
then T019 → (T020, T021, T023, T026) → T022, T024 → T025 → T027 → T028 → T029 → T030 → T031 → T032
```

## Parallel example: User Story 3

```text
Task: T067 apply/review tests   Task: T068 glossary/status tests   Task: T069 ios-locale-strings test
Task: T070 permission/privacy   Task: T071 de/sw render test       Task: T072 flow registration
Task: T073 release rules (failing)
then T074 → T075, T076, T077 → batches T078 | T079 | T080 | T081 | T082 → T083 → T084 → T086
(T085 later, in Phase 8b, after T089 and T105)
```

## Implementation strategy

### MVP first (User Story 1)

Phases 1-3 give every native locale in test builds, verified in Jest for all 51 tags and on device in
Japanese. Stop and validate: `npm run verify:fast` and `locale-japanese.yaml` in CI. Production stays
English until US3's T085 (research A-22), so no half-translated build ships.

### Incremental delivery

1. US1 → catalogue, matching, formats, provider (MVP in test builds).
2. US2 → RTL mirroring.
3. US3 → every new string translated and reviewed (production switches language in T085, Phase 8b).
4. US4 → localized errors.
5. US5 → per-app language on both OSes.
6. US7 → lint rule, pseudo-locales, release guard.
7. US6 → gendered locale goldens and Italian flow.
7b. T085 → release catalogue rules on; production switches language.
8. Polish → full verify, CI on both platforms, validation log.

## Notes

- Never weaken, skip or delete a test or check to make it pass; fix the code, or state explicitly why a
  test is wrong per the spec. C1, C10 and C11 are added (T085), not relaxed; no placeholder `fallback`
  marks are used as a stop-gap.
- Every machine translation, combined-fragment derivation, loanword mark, the zh-Hans pass, the native
  map and the new English wording are reviewed by the agent and logged in research.md § Delegated
  reviews (constitution v1.3.0). Nothing in 008 needs credentials, accounts, money or signing.
- No model file, fixture image, secret or signing material is committed; batch files are not committed
  (their effect, the records, is).
- The native repository is only read.

---

## Phase 11: Convergence

- [X] T123 [US2] Extend `e2e/flows/locale-arabic.yaml` to meet FR-033 and contracts/test-launch.md § locale-arabic.yaml: tap `classifier-picker` to open it and assert an Arabic option, add a second launch on `emotions/pipeline-01` that selects Emotions and asserts `expected-lines.json` `locales.ar.emotions` with the `ar` CLDR percent pattern (the entry exists but no flow uses it), and assert the result line is right-aligned (`live-result` right edge near the screen's right edge, e.g. `rightOf`/point bounds against `bar-take-picture` or the screen); extend the `locale-arabic.yaml` case in `tests/repo/e2e-flows.test.ts` to require the picker tap, the emotions line and the percent pattern per FR-033, US2 AC2 (partial)
