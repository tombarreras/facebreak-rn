---

description: "Task list for feature 007-settings-privacy-licenses"
---

# Tasks: Settings, Privacy Notice, Licenses, and In-App Review

**Input**: Design documents from `specs/007-settings-privacy-licenses/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (Principles II-V) requires a Jest test for every core module and
a Maestro flow on the fake camera for every user-facing flow; FR-007 and FR-073 require Jest tests for
every setting and every review rule, and SC-003 requires 100% coverage of the validation, default and
review-boundary rules. Every task that changes behaviour is paired with the test that proves it: core
logic with a `packages/core/src/**/*.test.ts` Jest test (project `core`); adapters, config, test-only
surfaces and UI with a `src/**/*.test.ts(x)` or `app.config` Jest test (project `app`, `jest-expo`);
scripts, verify checks and repository rules with `scripts/**/*.test.ts` / `tests/repo/*.test.ts`
(project `tooling`); each user story's primary scenario with a Maestro flow
([contracts/test-launch.md](contracts/test-launch.md)) plus its `tests/repo/e2e-flows.test.ts` check.
Model, pipeline and display goldens are unchanged; 005's share references change because the box
width becomes points (FR-010, research A-6, A-33) and are re-recorded and called out (Principle IV).
Within each phase, test tasks come first and MUST fail before the implementation task they cover is
done. Existing tests are never weakened; the only edits to existing tests follow new spec behaviour and
are named as such (`boxWidthPx` → `boxWidthPt`, FR-010; the still screen's Settings step, 004 A-16).

**Organization**: tasks are grouped by user story in spec priority order: US1 (P1, appearance), US2
(P1, numeric entry), US3 (P1, privacy), US4 (P2, detection and averaging), US5 (P2, licences), US6
(P2, Premium Status and About), US7 (P3, review prompt). The settings core, storage, unit rename and
`AppServices` wiring are Foundational. Each story adds its own Settings rows (research A-34).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story the task belongs to (US1-US7)
- Every task names its exact file paths

## Path conventions

Paths follow [plan.md, Project Structure](plan.md#project-structure):
- pure core in `packages/core/src/{settings,review,licenses,privacy}/` (plus `live/settings.ts`,
  `share/`, `i18n/`, `index.ts`), Jest project `core`
- Expo app in `app/settings/` (routes) and `src/` (adapters in `src/adapters/{storage,review,locale}/`,
  UI in `src/ui/settings/`, `src/ui/review/`, `src/ui/live/`, `src/ui/still/`; test-only code in
  `src/testing/` with production stubs in `src/testing-stub/`), Jest project `app`
- config in `app.config.ts`, `plugins/with-license-report.ts`, `src/config/`
- build tooling in `scripts/licenses/`, `scripts/privacy/`, `scripts/verify/`; repo tests in
  `tests/repo/`; workflow in `.github/workflows/privacy-policy.yml`
- Maestro flows in `e2e/flows/`

Data-model citations use the form "data-model.md `Entity.field`". Native behaviour references are in
`C:\projects\tombarreras\facebreak` (read only, never modified), chiefly the settings XML
(`res/xml/preferences*.xml`, `values/strings.xml`, `values-es/strings.xml`), `Review.kt` and
`icon attributions.txt`.

---

## Phase 1: Setup (shared infrastructure)

**Purpose**: dependencies, empty core folders and ignore rules, so every later task compiles.

- [X] T001 Add `expo-store-review` 58.0.3 and `expo-application` 58.1.2 as exact-pinned `dependencies` with `npm install --save-exact` (updates `package.json` and `package-lock.json`); confirm `npm ls` resolves them and that neither adds a `.so` (16 KB lane, plan Constraints)
- [X] T002 [P] Create barrels `packages/core/src/settings/index.ts`, `packages/core/src/review/index.ts`, `packages/core/src/licenses/index.ts`, `packages/core/src/privacy/index.ts` (empty `export {}`) and re-export them from `packages/core/src/index.ts`
- [X] T003 [P] Add `src/licenses/*.generated.json` to `.gitignore` and create the empty folders `scripts/licenses/texts/`, `scripts/privacy/`, `plugins/`, `src/ui/settings/`, `src/ui/review/`, `src/adapters/review/`, `src/adapters/locale/`, `app/settings/license/` (git keeps them once later tasks add their first files)

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the settings core, the synchronous storage read, the point-based box width and the
`SettingsController` replacing `CONSTANT_SETTINGS` in `AppServices`. Defaults equal 002's constants,
so existing flows stay green. Blocks every story.

### Tests (write first, see them fail)

- [X] T004 [P] Write `packages/core/src/settings/definitions.test.ts`: `SETTING_DEFINITIONS` has the seven keys with the defaults of spec US1 AC1 and the ranges/options of data-model.md `SettingDefinition` (`boxLineWidth` 1–20 decimals 1, `analysisTime` 1–30 decimals 0); `SETTINGS_STORAGE_KEYS` equal the `settings.*` keys of data-model.md § SettingKey; `COLOR_KEYS` order and every `COLOR_HEX` value (research §3, FR-011); `FONT_SIZE_KEYS` order and every `FONT_SCALE` multiplier (FR-013); `DEFAULT_SETTINGS`
- [X] T005 [P] Write `packages/core/src/settings/parse.test.ts` with every case in contracts/settings-core.md § Jest cases for `parseNumberSetting` (width: `"abc"`, `""`, `"   "`, `"0"`, `"0.9"`, `"20.1"`, `"50"`, `"-5"`, `"+5"`, `"1e1"`, `"7.55"`, `"1,000"` refused with the right `reason`; `"1"`, `"20"`, `"7.5"`, `"7,5"` with `,`, `" 12 "`, `"05"` accepted; `"7,5"` with `.` refused; analysis time `"1"`, `"30"`, `"10"` accepted, `"0"`, `"31"`, `"2.5"`, `"2,5"`, `""`, `"x"` refused) (FR-010, FR-015, FR-017, A-4, A-9)
- [X] T006 [P] Write `packages/core/src/settings/convert.test.ts`: `loadSettings` per-key fallback (each key corrupt alone → only it defaults; removed option, `"7.55"`, `"NaN"`, out-of-range → default; unknown keys ignored; FR-006, edge cases "stored value invalid" and "future version"); `serializeSetting` canonical forms (`"7.5"`, `"12"`, `"on"`/`"off"`); `toLiveSettings(DEFAULT_SETTINGS)` equals 002's `DEFAULT_LIVE_SETTINGS` apart from `boxWidthPt`; every colour/size/mode key converts (FR-007)
- [X] T007 [P] Write `packages/core/src/settings/controller.test.ts`: constructor applies load rules; `set` updates `values()` and `get()`, fires listeners once synchronously and writes once; same value → no write, no event (A-10); writer rejection keeps the value (A-8); `set` with a value that bypassed parsing throws `RangeError`; subscribe/unsubscribe; `get()` cached until a change
- [X] T008 [P] Update `packages/core/src/live/settings.test.ts`, `packages/core/src/share/snapshot.test.ts` and `packages/core/src/share/compose.test.ts` for `boxWidthPt` and `strokeWidth = boxWidthPt × scale` (spec change FR-010, research A-6; named as such)
- [X] T009 [P] Extend `src/adapters/storage/file-preferences.test.ts` with `readAllSync()` cases: missing file, corrupt JSON, wrong `version`, valid file → values; never throws (contracts/settings-core.md § Adapter)
- [X] T010 [P] Write `src/adapters/locale/decimal-separator.test.ts`: `en` → `.`, `de`/`es` → `,`, unknown locale → `.` (A-9)
- [X] T011 [P] Update `src/ui/live/face-box-overlay.test.tsx` and `src/adapters/share/share-composer.test.ts`: the box is drawn `widthPt` wide with no `PixelRatio` division (FR-010, A-6; named as a spec change)
- [X] T012 [P] Extend `src/ui/app-services.test.ts`: `createAppServices` builds one `SettingsController` from `readAllSync()` and the preference store and passes it as `settings` to the live and still environments; a stored `settings.boxColor = "red"` reaches `settings.get().boxColor` as `#FF0000` before the first frame (A-8, SC-002)
- [X] T013 [P] Extend `packages/core/src/i18n/messages.test.ts` (and `locales.test.ts` if it checks key parity) so every key in contracts/settings-ui.md § Strings and contracts/privacy.md § Notice structure exists in `en`, and the native-sourced labels (colours, sizes, modes, native titles/summaries) exist in `es` (A-23)

### Implementation

- [X] T014 [P] Implement `packages/core/src/settings/definitions.ts` (types `ColorKey`, `FontSizeKey`, `PerformanceModeKey`, `SettingName`, `SettingDefinition`, `SettingsValues`; constants per contracts/settings-core.md § API), implementing data-model.md `SettingsValues.boxLineWidth`, `SettingsValues.boxColor`, `SettingsValues.fontColor`, `SettingsValues.fontSize`, `SettingsValues.performanceMode`, `SettingsValues.analysisTime`, `SettingsValues.inAppReview` and data-model.md `SettingDefinition.key` / `SettingDefinition.kind` (`number`, `choice` or `switch`) / `SettingDefinition.default` / `SettingDefinition.min` / `SettingDefinition.max` / `SettingDefinition.decimals` / `SettingDefinition.options` (makes T004 pass)
- [X] T015 [P] Implement `packages/core/src/settings/parse.ts` `parseNumberSetting` per data-model.md § SettingsValues "Number entry" rules for `SettingsValues.boxLineWidth` and `SettingsValues.analysisTime`, returning data-model.md `ParseResult.ok` / `ParseResult.value` / `ParseResult.reason` (`reason` exactly one of `empty`, `notNumber`, `outOfRange`, `tooManyDecimals`) (makes T005 pass)
- [X] T016 Implement `packages/core/src/settings/convert.ts` (`loadSettings`, `serializeSetting`, `toLiveSettings`) per data-model.md § SettingsValues "Load" rules and the "Consumed as" column of § SettingKey (makes T006 pass)
- [X] T017 Implement `packages/core/src/settings/controller.ts` `SettingsController` implementing 002's `SettingsSource` and `PreferenceWriter` port per data-model.md § SettingsController and the "Set" rule (makes T007 pass); export everything from `packages/core/src/settings/index.ts`
- [X] T018 Rename `LiveSettings.boxWidthPx` → `boxWidthPt` in `packages/core/src/live/settings.ts`, `packages/core/src/share/snapshot.ts`, `packages/core/src/share/compose.ts`, `packages/core/src/share/reference.ts`, `packages/core/src/share/test-data.ts`; keep `CONSTANT_SETTINGS` for tests (makes T008 pass)
- [X] T019 Update `src/ui/live/FaceBoxOverlay.tsx` (prop `widthPt`, drop the `PixelRatio` division), `src/ui/live/LiveScreen.tsx`, `src/ui/still/StillScreen.tsx` and `src/adapters/share/share-composer.ts` for `boxWidthPt` (makes T011 pass)
- [X] T020 [P] Add `readAllSync()` to `src/adapters/storage/file-preferences.ts` using `File.textSync` as 006's entitlement cache (makes T009 pass)
- [X] T021 [P] Implement `src/adapters/locale/decimal-separator.ts` with `Intl.NumberFormat(locale).formatToParts(1.1)` (makes T010 pass)
- [X] T022 Wire `SettingsController` into `src/ui/app-services.ts` (built once from `readAllSync()` and the store; replaces `CONSTANT_SETTINGS` in `src/ui/live/live-environment.tsx` and `src/ui/still/still-environment.tsx`) (makes T012 pass)
- [X] T023 [P] Add the English strings of contracts/settings-ui.md § Strings and contracts/privacy.md § Notice structure to `packages/core/src/i18n/messages.ts` (`APP_MESSAGE_KEYS`) and `packages/core/src/i18n/en.ts`, and the Spanish labels from the native `values-es/strings.xml` (colours, sizes, modes, native titles and summaries) to the `es` table (A-23) (makes T013 pass)
- [x] T024 Re-record the share references in `golden/references/share/{android,ios}/*.png`: after the first CI run with T018-T019, download the device lanes' golden artifacts, run `npm run golden:record-share -- --from <dir>` per platform, review every image (box stroke now in points, everything else unchanged) and record the review under "Delegated reviews" in `specs/007-settings-privacy-licenses/research.md` (approvedBy "claude (delegated by tombarreras)"); name the change in the pull request (Principle IV, A-6, A-33) — PENDING CI (iteration 1): needs the device lanes' golden artifacts from the first CI run after the PR — PARTIAL: Android references re-recorded (0afd899). iOS references still to record: the iOS lane never reached `golden-share-ios` (simulator timeouts in runs 50565567396 and 50573378561); the next iOS run that produces `verify-ios` share images records them (008 or later). — Done: iOS references re-recorded from run 51139051938 and reviewed (research "Delegated reviews", 2026-12-22).

**Checkpoint**: `npx jest packages/core/src/settings packages/core/src/live packages/core/src/share src/adapters/storage src/adapters/locale src/ui/app-services.test.ts` green; behaviour unchanged except the box width unit.

---

## Phase 3: User Story 1 - Customise how results look on the overlay (Priority: P1) MVP

**Goal**: a gear on the live and still top bars opens Settings; Box colour, Font colour, Font size and
Box line width can be changed; the overlay uses them on return and after a relaunch or language change.

**Independent Test**: `settings-appearance.yaml` on the fake camera (contracts/test-launch.md);
Jest: settings survive a simulated restart and a locale change (T006, T012).

### Tests (write first, see them fail)

- [X] T025 [P] [US1] Write `src/ui/settings/settings-screen.test.tsx`: Display group rows `settings-box-line-width`, `settings-box-color`, `settings-font-color`, `settings-font-size` with defaults `5`, `Green`, `White`, `Medium` (US1 AC1); each row has `accessibilityRole="button"`, a label and its value announced (FR-018); headers have `accessibilityRole="header"`; no row or text matching GDPR, consent, Usage data or Personalized ads in `en` and `es` (FR-003, SC-007); Back control `settings-back`
- [X] T026 [P] [US1] Write `src/ui/settings/choice-dialog.test.tsx`: `settings-dialog` lists `settings-option-<key>` in data-model.md order with `accessibilityState.selected` on the current value; tapping a row calls `set` once and closes (FR-023); tapping the current value writes nothing (A-10); `settings-dialog-cancel` closes without change; labels are translated while stored values stay keys (FR-004)
- [X] T027 [P] [US1] Write `src/ui/settings/number-dialog.test.tsx` (accept path): `settings-number-input` starts with the current value in the locale's format, `keyboardType` `decimal-pad` for width; `settings-number-ok` with `"10"` saves 10 and closes; `"7,5"` with a comma separator saves 7.5 (US2 AC2); `settings-number-cancel` discards (A-27)
- [X] T028 [P] [US1] Write `src/ui/settings/settings-button.test.tsx` and extend `src/ui/live/live-screen.test.tsx` and `src/ui/still/still-screen.test.tsx`: `settings-button` (label `settings.open`) is in the top bar end corner of both screens when `BUILT_FEATURES` has `settings`; on the still screen it dispatches 004's `opened` event with `route: 'settings'` before navigating (004 §9), and after a font colour change the still overlay re-reads `settings.get()` and draws with the new `textColor` (US1 AC5); extend `src/config/built-features.test.ts` for `settings`
- [X] T029 [P] [US1] Extend `src/testing/test-diagnostics.test.tsx` (and the stub test if present): `overlay-style` reads `color=<key> width=<n> text=<key> size=<key>` from the current settings and updates on change; the production stub renders nothing (A-24)
- [X] T030 [P] [US1] Extend `tests/repo/e2e-flows.test.ts` with the new testIDs (`settings-button`, `settings-*` rows, `settings-option-*`, `settings-number-*`, `overlay-style`) and the `settings-appearance.yaml` flow
- [X] T031 [US1] Write `e2e/flows/settings-appearance.yaml` per contracts/test-launch.md (fake camera `age/pipeline-03`: defaults visible → Box color Red → Font color Yellow → Font size Very Large → Box line width 10 → back → `overlay-style` = `color=red width=10 text=yellow size=veryLarge` → relaunch without clearState → same → relaunch with `locale: es` → "Rojo" shown and style unchanged → no consent/usage/ads text)

### Implementation

- [X] T032 [P] [US1] Implement `src/ui/settings/SettingRow.tsx` (title, summary, value, `accessibilityRole`, `accessibilityValue`) and `src/ui/settings/ChoiceDialog.tsx` (makes T026 pass)
- [X] T033 [P] [US1] Implement `src/ui/settings/NumberDialog.tsx` accept path using `parseNumberSetting` and `decimal-separator.ts` (makes T027 pass)
- [X] T034 [US1] Implement `src/ui/settings/SettingsScreen.tsx` with the Display group of contracts/settings-ui.md § Layout (box line width, box colour, font colour, font size) reading `SettingsController.values()` and calling `set`, plus route `app/settings/index.tsx` registered in `app/_layout.tsx` (makes T025 pass)
- [X] T035 [US1] Implement `src/ui/settings/SettingsButton.tsx` (MaterialIcons gear) and place it in the live and still top bars (`src/ui/live/LiveScreen.tsx`, `src/ui/still/StillScreen.tsx`); add `settings` to `src/config/built-features.ts` (makes T028 pass)
- [X] T036 [US1] Add `overlay-style` to `src/testing/test-diagnostics.tsx` (stub in `src/testing-stub/test-diagnostics.tsx` unchanged: renders nothing) (makes T029 pass)
- [x] T037 [US1] Run `settings-appearance.yaml` in CI on Android and iOS (with T030 green locally); fix code, never the flow's assertions, until both pass (SC-001, SC-002) — PENDING CI (iteration 1): flow written and validated by tests/repo/e2e-flows.test.ts; runs in CI after the PR — Done on Android: `settings-appearance` passed in runs 50565567396 and 50573378561. iOS: not run (simulator timeouts, failure kind `infra`; see Validation log).

**Checkpoint**: US1 independently testable: Settings opens from both screens, appearance changes show on the overlay and persist.

---

## Phase 4: User Story 2 - Enter numeric settings safely (Priority: P1)

**Goal**: invalid box line width and analysis time entries are refused with a range message announced
once; analysis time can be set and restarts averaging.

**Independent Test**: `settings-numeric.yaml`; Jest parse cases (T005).

### Tests (write first, see them fail)

- [X] T038 [P] [US2] Extend `src/ui/settings/number-dialog.test.tsx` with refusals: `"abc"`, `""`, `"0"`, `"50"`, `"7.55"` keep the dialog open, show `settings-number-error` with `settings.boxLineWidth.invalid`, announce it once through 002's announcement helper (FR-017, 002 FR-042), and keep 5; analysis time `"2.5"`, `"31"` show `settings.analysisTime.invalid`; `keyboardType` `number-pad` for analysis time (FR-016a)
- [X] T039 [P] [US2] Extend `src/ui/settings/settings-screen.test.tsx`: Prediction group row `settings-analysis-time` shows `5 seconds` and opens the number dialog
- [X] T040 [P] [US2] Extend `src/ui/live/use-live-session.test.tsx`: an `analysisTimeS` change from the `SettingsController` restarts the averaging window with the new length (FR-022, US2 AC3); an equal value does not (A-10)
- [X] T041 [P] [US2] Extend `src/testing/test-diagnostics.test.tsx` with `averaging-window-s` (A-24); extend `tests/repo/e2e-flows.test.ts` with `settings-number-error`, `averaging-window-s` and `settings-numeric.yaml`
- [X] T042 [US2] Write `e2e/flows/settings-numeric.yaml` per contracts/test-launch.md (Box line width "abc" → error, row still 5 → "12" → OK → back → `width=12`; Analysis time "2.5" → error → "10" → `averaging-window-s` = 10)

### Implementation

- [X] T043 [US2] Add refusal handling to `src/ui/settings/NumberDialog.tsx` (error text, single announcement, previous value kept) (makes T038 pass)
- [X] T044 [US2] Add the Prediction group with `settings-analysis-time` to `src/ui/settings/SettingsScreen.tsx` (makes T039 pass)
- [X] T045 [US2] Make the averaging window follow `analysisTimeS` changes in `src/ui/live/use-live-session.ts` if 002's path does not already (makes T040 pass)
- [X] T046 [US2] Add `averaging-window-s` to `src/testing/test-diagnostics.tsx` (makes T041 pass); run `settings-numeric.yaml` in CI on both platforms — code done; CI run pending (T117)

**Checkpoint**: US1 and US2 work independently.

---

## Phase 5: User Story 3 - Read what the app does with my data (Priority: P1)

**Goal**: a bundled, offline privacy notice reachable from Settings, a hosted policy built from the
same source, the iOS privacy manifest, store answers and the dependency re-check guard.

**Independent Test**: `settings-privacy.yaml` (Android offline, iOS online); Jest page and config tests.

### Tests (write first, see them fail)

- [X] T047 [P] [US3] Write `packages/core/src/privacy/notice.test.ts`: `PRIVACY_NOTICE` sections in the order of data-model.md `PrivacySection.id`, each with existing heading/body message keys; rendering substitutes `{email}` and `{url}`; the English text covers every FR-040 bullet (on-device, no ads/analytics/tracking, store-only network, stored items incl. last classifier and review timing, camera and photo picker, contact)
- [X] T048 [P] [US3] Extend `src/config/app-config.test.ts`: `PRIVACY_POLICY_URL` is https and ends in `/privacy/`; `privacyContactEmail('production', undefined | 'bad')` throws without echoing the value; test/development use `privacy@example.invalid`; `extra.privacyPolicyUrl` / `extra.privacyContactEmail` set; `ios.privacyManifests` has `NSPrivacyTracking: false`, empty `NSPrivacyTrackingDomains` and `NSPrivacyCollectedDataTypes`, and the four required-reason entries (FR-043, A-17, A-29)
- [X] T049 [P] [US3] Write `src/config/privacy-config.test.ts`: reads both values from `Constants.expoConfig.extra`
- [X] T050 [P] [US3] Write `src/ui/settings/privacy-screen.test.tsx`: `privacy-notice` root, one `privacy-section-<id>` per section with header role, contact email text and `mailto:` link, `privacy-view-online` calls `Linking.openURL(PRIVACY_POLICY_URL)` and ignores a rejection (US3 AC2, edge case); no fetch or web view (SC-004); extend `settings-screen.test.tsx` with the Privacy group row `settings-privacy` → `/settings/privacy`
- [X] T051 [P] [US3] Write `scripts/privacy/build-page.test.ts`: the page contains every section's heading and body, the URL and the email; no `<script>`, no external resource; the root `index.html` redirects to `privacy/` (A-18)
- [X] T052 [P] [US3] Write `tests/repo/privacy-workflow.test.ts`: `.github/workflows/privacy-policy.yml` triggers on the listed paths and `workflow_dispatch`, has only `pages: write`/`id-token: write`, uploads only `artifacts/privacy-site`, pins actions to SHAs, and fails when `vars.FACEBREAK_PRIVACY_EMAIL` is unset
- [X] T053 [P] [US3] Write `tests/repo/privacy-review.test.ts`: fails, naming the package and FR-040 to FR-043, when `package.json` `dependencies` has a name missing from `scripts/licenses/privacy-reviewed.json` (FR-044, A-28)
- [X] T054 [P] [US3] Extend `tests/repo/e2e-flows.test.ts` with `privacy-notice`, `privacy-section-*`, `privacy-view-online`, `settings-privacy` and the `settings-privacy.yaml` flow
- [X] T055 [US3] Write `e2e/flows/settings-privacy.yaml` per contracts/test-launch.md (Android: airplane mode on as `live-offline`; Settings → Privacy notice → "never leave your device" and "no advertising, no analytics and no tracking" visible → scroll → `privacy-view-online` visible)

### Implementation

- [X] T056 [P] [US3] Implement `packages/core/src/privacy/notice.ts` (`PRIVACY_NOTICE`, `PrivacySection`, render helper, last-updated date constant) per data-model.md `PrivacySection.id`, `PrivacySection.heading`, `PrivacySection.body` and `PrivacyConfig.policyUrl` / `PrivacyConfig.contactEmail`; export from `packages/core/src/privacy/index.ts` (makes T047 pass)
- [X] T057 [US3] Add `PRIVACY_POLICY_URL`, `PRIVACY_EMAIL_ENV`, `PRIVACY_EMAIL_PLACEHOLDER`, `privacyContactEmail`, `extra` fields and `ios.privacyManifests` to `app.config.ts` (makes T048 pass)
- [X] T058 [P] [US3] Implement `src/config/privacy-config.ts` (makes T049 pass)
- [X] T059 [US3] Implement `src/ui/settings/PrivacyScreen.tsx` and route `app/settings/privacy.tsx`; add the Privacy group and `settings-privacy` row to `src/ui/settings/SettingsScreen.tsx` (makes T050 pass)
- [X] T060 [P] [US3] Implement `scripts/privacy/build-page.ts` writing `artifacts/privacy-site/privacy/index.html` and `artifacts/privacy-site/index.html` (makes T051 pass)
- [X] T061 [US3] Write `.github/workflows/privacy-policy.yml` per contracts/privacy.md § Hosted page (makes T052 pass); if `gh api` permits, enable Pages with the "GitHub Actions" source, else leave it as the maintainer touchpoint of quickstart §5 (A-16) — workflow written; Pages enablement via gh api was refused by the unattended run, left to the maintainer (research A-39, docs/release-checklist.md)
- [X] T062 [P] [US3] Write `scripts/licenses/privacy-reviewed.json` listing every current production dependency with today's review date, after checking each one against FR-040 to FR-043 (record the review under "Delegated reviews" in `specs/007-settings-privacy-licenses/research.md`) (makes T053 pass)
- [X] T063 [P] [US3] Write `docs/release-checklist.md` § Privacy: notice, policy URL in both consoles, contact email equal to both listings' developer contact, App Store "Data Not Collected", privacy manifest, Play Data safety answers (contracts/privacy.md § Store declarations), and the FR-044 re-check rule
- [x] T064 [US3] Run `settings-privacy.yaml` in CI on both platforms — PENDING CI (iteration 1): runs in CI after the PR — Done on Android: `settings-privacy` passed in runs 50565567396 and 50573378561. iOS: not run (simulator timeouts; see Validation log).

**Checkpoint**: US3 independently testable; the policy page builds locally with `node scripts/privacy/build-page.ts`.

---

## Phase 6: User Story 4 - Choose detection accuracy and averaging (Priority: P2)

**Goal**: Performance mode can be switched and the live and still pipelines pick it up without a restart.

**Independent Test**: `settings-detection.yaml`; `still-reclassify.yaml` Settings step.

### Tests (write first, see them fail)

- [X] T065 [P] [US4] Extend `src/ui/settings/settings-screen.test.tsx`: Face Detection group row `settings-performance-mode` shows "Fast and accurate", opens the choice dialog with `settings-option-fast` / `settings-option-accurate`
- [X] T066 [P] [US4] Extend `src/ui/live/use-live-session.test.tsx` (and `src/ui/still/use-still-session.test.tsx`): a `performanceMode` change applies to the next processed frame without restarting the session (FR-021, US4 AC1)
- [X] T067 [P] [US4] Extend `src/testing/test-diagnostics.test.tsx` with `detector-mode` (`fast`/`accurate`, the mode of the detector in use) (A-24); extend `tests/repo/e2e-flows.test.ts` with `detector-mode`, `settings-detection.yaml` and the changed `still-reclassify.yaml`
- [X] T068 [US4] Write `e2e/flows/settings-detection.yaml` (Performance mode → Slow and even more accurate → back → `detector-mode` = `accurate` and `live-result` visible) and add the Settings step deferred by 004 A-16 to `e2e/flows/still-reclassify.yaml` (open Settings from the still screen, change Performance mode, return, assert the result is redrawn)

### Implementation

- [X] T069 [US4] Add the Face Detection group with `settings-performance-mode` to `src/ui/settings/SettingsScreen.tsx` (makes T065 pass)
- [X] T070 [US4] Make the live and still sessions (`src/ui/live/use-live-session.ts`, `src/ui/still/use-still-session.ts`) pass `performanceMode` changes to the detector on the next frame where 002/004's path does not already (makes T066 pass)
- [X] T071 [US4] Add `detector-mode` to `src/testing/test-diagnostics.tsx` (makes T067 pass); run `settings-detection.yaml` and `still-reclassify.yaml` in CI on both platforms — code done; CI run pending (T117)

**Checkpoint**: US4 independently testable.

---

## Phase 7: User Story 5 - Open-source licenses and credits (Priority: P2)

**Goal**: a licence list generated at build time from the JS, Gradle and CocoaPods trees plus the
asset attribution record, with checks that fail the build; Licenses list and detail screens.

**Independent Test**: `settings-licenses.yaml`; generator tests with a deliberately unlicensed fixture (SC-006).

### Tests (write first, see them fail)

- [X] T072 [P] [US5] Write `packages/core/src/licenses/merge.test.ts` with every case in contracts/licenses-build.md § Core Jest cases (MIT with file; `"license": "Apache-2.0"` only; `(MIT OR Apache-2.0)`; `UNLICENSED`/missing and no file → `LicenceError` naming it; AndroidX POM by Apache URL; ML Kit POM mapped by URL; unknown POM licence → error; pod with empty text → error; dedupe and ordering: attributions first, then by name; `buildLicenceList` output shape)
- [X] T073 [P] [US5] Write `packages/core/src/licenses/attributions.test.ts`: `attributionEntries` maps records to entries with `source: 'asset'`; `checkAttributionCoverage` reports a missing file, an overlapping glob (ambiguous), an unused record, and models matched by name from `golden/models.lock.json` (A-31)
- [X] T074 [P] [US5] Write `scripts/licenses/generate.test.ts` with fixtures under `scripts/licenses/__fixtures__/` (small lockfile, `node_modules` stubs, Maven report, Pods plist, Podfile.lock, attributions): `--platform js-only|android|ios` writes `src/licenses/licenses.generated.json`-shaped output; dev packages and `packages/*`/`modules/*` skipped; a deliberately unlicensed package exits 1 naming it (SC-006, US5 AC2); a missing attribution exits 1 naming the file
- [X] T075 [P] [US5] Write `scripts/licenses/assert-bundled.test.ts` with fixture bundle strings: passes for a matching `platform` with at least one entry of that `source`; fails for `js-only` or a mismatched platform (A-32); extend `scripts/verify/checks/build-android.test.ts` and `build-ios.test.ts` to expect the call after a successful build
- [X] T076 [P] [US5] Write `scripts/verify/checks/licenses.test.ts` and extend `scripts/verify/checks/index.test.ts`: the `licenses` check runs the js-only generator and attribution coverage, is in `verify:fast` and CI `static`, and fails naming the offender
- [X] T077 [P] [US5] Extend `src/config/app-config.test.ts` for `plugins/with-license-report.ts`: Android apply line in `android/app/build.gradle`, `preBuild` and `createBundle*JsAndAssets` depend on `facebreakLicenseReport`; iOS build phase "Generate licence list" before "Bundle React Native code and images"; registered for every variant
- [X] T078 [P] [US5] Write `src/ui/settings/licenses-screen.test.tsx` and `src/ui/settings/license-detail-screen.test.tsx`: "Credits" header then "Open source components"; row `license-<id>` shows name, version and licence; detail shows `license-detail-name`, `-version`, `-licence`, `-text` (selectable) and `license-detail-link` only when `url` exists (FR-054); the "Face id" (inipagistudio) and "Crown" (Freepik) credits with Flaticon links render (FR-052); extend `settings-screen.test.tsx` with `settings-licenses` → `/settings/licenses`
- [X] T079 [P] [US5] Extend `tests/repo/prepare-hooks.test.ts`: `prepare` runs `node scripts/licenses/generate.ts --platform js-only`; extend `tests/repo/e2e-flows.test.ts` with `license-*` testIDs and `settings-licenses.yaml`
- [X] T080 [US5] Write `e2e/flows/settings-licenses.yaml` (Open source licenses → "Face id", "inipagistudio", "Crown", "Freepik" visible → scroll to `license-npm:react-native@…` → open → `license-detail-text` contains "MIT License")

### Implementation

- [X] T081 [P] [US5] Implement `packages/core/src/licenses/schema.ts` and `packages/core/src/licenses/merge.ts` (`npmEntries`, `mavenEntries`, `podEntries`, `buildLicenceList`, `LicenceError`) per contracts/licenses-build.md, implementing data-model.md `LicenceEntry.id`, `LicenceEntry.source`, `LicenceEntry.name`, `LicenceEntry.version`, `LicenceEntry.licence`, `LicenceEntry.text`, `LicenceEntry.url` and `LicenceList.version` (always `1`) / `LicenceList.platform` / `LicenceList.generatedFrom` / `LicenceList.entries` (makes T072 pass)
- [X] T082 [P] [US5] Implement `packages/core/src/licenses/attributions.ts` (`attributionEntries`, `checkAttributionCoverage`) per data-model.md `AttributionRecord.id`, `AttributionRecord.files`, `AttributionRecord.models` and the coverage rule (makes T073 pass); export both modules from `packages/core/src/licenses/index.ts`
- [X] T083 [US5] Write `assets/attributions.json` with `flaticon-crown`, `flaticon-face-id` and `facebreak-models` (files `assets/models/*.tflite`, `models: '*'`, A-21, A-31), filling data-model.md `AttributionRecord.title`, `AttributionRecord.author`, `AttributionRecord.source`, `AttributionRecord.sourceUrl`, `AttributionRecord.licence`, `AttributionRecord.credit` with the Flaticon wording and links of FR-052 (checked against the native `icon attributions.txt`)
- [X] T084 [US5] Write `scripts/licenses/known-licenses.json` (SPDX names, Google SDK terms by POM URL, A-20) and `scripts/licenses/texts/*.txt` (SPDX texts for identifiers used without a file: at least MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, plus any the generator reports)
- [X] T085 [US5] Implement `scripts/licenses/generate.ts` (Node 24, inputs/outputs per contracts/licenses-build.md § Script) and add `licenses:generate` to `package.json`, appended to `prepare` (makes T074 and T079's prepare check pass); run it and fix every reported real dependency by adding known licences, never by skipping a package
- [X] T086 [US5] Implement `scripts/verify/checks/licenses.ts`, register it in `scripts/verify/checks/index.ts` and `check-ids.ts` (makes T076 pass)
- [X] T087 [US5] Implement `scripts/licenses/android-licenses.gradle` (task `facebreakLicenseReport` resolving `releaseRuntimeClasspath` POMs into `build/facebreak/maven-deps.json`, then running the generator for `android`) and `plugins/with-license-report.ts` (copies and applies the Gradle script; adds the iOS build phase), registered in `app.config.ts` (makes T077 pass)
- [X] T088 [US5] Implement `scripts/licenses/assert-bundled.ts` and call it from `scripts/verify/checks/build-android.ts` and `build-ios.ts` after a successful build (makes T075 pass)
- [X] T089 [US5] Implement `src/ui/settings/LicensesScreen.tsx` (`FlatList` over the bundled `src/licenses/licenses.generated.json`), `src/ui/settings/LicenseDetailScreen.tsx`, routes `app/settings/licenses.tsx` and `app/settings/license/[id].tsx`, and the `settings-licenses` row in the About group of `src/ui/settings/SettingsScreen.tsx` (makes T078 pass)
- [x] T090 [US5] Run `build-android`, `build-ios` (native hooks + `assert-bundled`) and `settings-licenses.yaml` in CI on both platforms — PENDING CI (iteration 1): Android Gradle licence task verified locally (900 entries); build checks and the flow run in CI after the PR — Done: `build-android` and `build-ios` passed (iOS test build with the licence build phase, runs 50565567396 and 50573378561); `settings-licenses` passed on Android. iOS flow not run (simulator timeouts).

**Checkpoint**: US5 independently testable; removing an `assets/attributions.json` record makes `npm run verify:fast -- --only licenses` fail naming the icon files.

---

## Phase 8: User Story 6 - Premium status and About (Priority: P2)

**Goal**: Premium Status row with 006 wording opening the Premium screen; About with name, running
version and build, both disclaimer lines and links.

**Independent Test**: `settings-about.yaml` with the fake store free and premium.

### Tests (write first, see them fail)

- [X] T091 [P] [US6] Extend `src/ui/settings/settings-screen.test.tsx`: Premium Status group row `settings-premium-status` shows 006's `premium.status.*` wording for free, premium and pending, updates when `PremiumController` changes, and calls `openPremium()` (FR-030, US6 AC1); About group row `settings-about` → `/settings/about`
- [X] T092 [P] [US6] Write `src/ui/settings/about-screen.test.tsx`: `about-app-name` "FaceBreak", `about-version` "Version 1.0.0 (55)" from mocked `expo-application` `nativeApplicationVersion`/`nativeBuildVersion` (A-15), `about-disclaimer` with 003's `framing.entertainment` then `framing.ancestry` (FR-060), `about-privacy` → `/settings/privacy`, `about-licenses` → `/settings/licenses` (FR-061), and no retired entry (SC-007); implements data-model.md `AboutInfo.version`, `AboutInfo.build`, `AboutInfo.disclaimer`
- [X] T093 [P] [US6] Extend `tests/repo/e2e-flows.test.ts` with `settings-premium-status`, `about-*` and `settings-about.yaml`
- [X] T094 [US6] Write `e2e/flows/settings-about.yaml` per contracts/test-launch.md (free text → tap → `premium-status-free` → back → About → `about-version` matches `Version .* \(\d+\)`, both disclaimer lines; repeat with `entitlement: premium`)

### Implementation

- [X] T095 [US6] Add the Premium Status group (row using 006's `PremiumController` status and `openPremium()`) and the `settings-about` row to `src/ui/settings/SettingsScreen.tsx` (makes T091 pass)
- [X] T096 [US6] Implement `src/ui/settings/AboutScreen.tsx` and route `app/settings/about.tsx`, implementing data-model.md `AboutInfo.appName` (`FaceBreak`), `AboutInfo.version` / `AboutInfo.build` (from `expo-application`, shown as `Version <version> (<build>)`) and `AboutInfo.disclaimer` (`framing.entertainment` then `framing.ancestry`) (makes T092 pass); run `settings-about.yaml` in CI on both platforms

**Checkpoint**: US6 independently testable.

---

## Phase 9: User Story 7 - Polite review prompt with an opt-out (Priority: P3)

**Goal**: the native review rules as a pure state machine on both platforms, every non-classifier
control resetting the streak, an In-app review switch, and a fake service and clock for Maestro.

**Independent Test**: Jest review cases (FR-073, SC-003); `settings-review.yaml`.

### Tests (write first, see them fail)

- [X] T097 [P] [US7] Write `packages/core/src/review/trigger.test.ts` with every case in contracts/review.md § Core Jest cases: spec US7 AC1–AC8; 59 vs 60 minutes since first launch; 4 vs 5 minutes since start; 30 vs 60 minutes since last request across a simulated restart (new trigger from the written snapshot); disabled never requests; 7th/8th change after a time-blocked 6th requests once time is met (A-1); each `InteractionKind` resets; corrupt stored times treated as missing; future first-launch and last-request clamped to now and persisted (A-12); streak never exceeds 6
- [X] T098 [P] [US7] Write `src/adapters/review/store-review.test.ts`: `isAvailable` then `requestReview` after `delayMs` (default 1000, A-13); unavailable → no request; every error swallowed and `request()` never rejects; `storeUrl` never used (FR-074)
- [X] T099 [P] [US7] Write `src/ui/review/review-interactions.test.ts`: `classifierChosen({changed:true})` → `classifierChanged` and, on `{request:true}`, `ReviewPort.request()` once; `changed:false` does nothing (A-11); `openPremium:true` → `otherInteraction('lockedClassifier')`; `interaction(kind)` forwards
- [X] T100 [P] [US7] Extend `src/ui/live/live-screen.test.tsx` and `src/ui/still/still-screen.test.tsx` with a spy `ReviewInteractions`: tapping every control once (Gallery, Take Picture, lens switch, Share, Live, Premium indicator, Settings gear, retry, still `gesture-ended`) reports the right `InteractionKind`; opening and dismissing the classifier picker reports nothing (A-11); `AppState` changes and rotation report nothing (FR-071); extend `src/ui/premium/premium-screen.test.tsx` for its buttons (`premium`)
- [X] T101 [P] [US7] Write `src/testing/fake-review.test.ts`, `src/testing/review-test-controls.test.tsx` and the stub tests under `src/testing-stub/`: fake counts requests, clock = `Date.now() + offset`, `advance(ms)`, seeds `review.firstLaunchAt` and app start from the launch arguments; controls render `review-requests`, `review-streak`, `test-review-advance-hour`; stubs return `null` / render nothing; extend `tests/repo/testing-stubs.test.ts` for the two new modules
- [X] T102 [P] [US7] Extend `src/adapters/launch-args.test.ts`: `review` (`fake`/`real`), `reviewFirstLaunchAgoMin` (0–100000), `reviewAppStartAgoMin` (0–1440); invalid values raise `LaunchArgumentsError`; production ignores them
- [X] T103 [P] [US7] Extend the release-guard tests (`scripts/verify/release-guard/*.test.ts` or the existing guard test) so a production bundle containing `FACEBREAK_FAKE_REVIEW` or `FACEBREAK_REVIEW_TEST_CONTROLS` fails and a test bundle passes (FR-075)
- [X] T104 [P] [US7] Extend `src/ui/app-services.test.ts`: one `ReviewTrigger` started once per cold start with `SYSTEM_CLOCK` (or the fake clock in test builds), `enabled` reading `SettingsController.values().inAppReview`; extend `settings-screen.test.tsx` with the Privacy group switch `settings-in-app-review` (`accessibilityRole="switch"`, default on, toggles `inAppReview`, FR-016)
- [X] T105 [P] [US7] Extend `tests/repo/e2e-flows.test.ts` with `review-requests`, `review-streak`, `test-review-advance-hour`, `settings-in-app-review` and `settings-review.yaml`
- [X] T106 [US7] Write `e2e/flows/settings-review.yaml` per contracts/test-launch.md (`reviewFirstLaunchAgoMin: 120`, `reviewAppStartAgoMin: 10` → 6 different classifiers → `review-requests` = 1 → Settings → In-App review off → back → advance hour → 6 changes → still 1)

### Implementation

- [X] T107 [P] [US7] Implement `packages/core/src/review/trigger.ts` (`Clock`, `SYSTEM_CLOCK`, constants, `InteractionKind`, `ReviewTrigger`, `ReviewPort`) per data-model.md § Review prompt state, implementing data-model.md `ReviewStore.firstLaunchAt`, `ReviewStore.lastRequestAt`, the per-session `appStartAt` / `streak` (0–6) fields, and `InteractionKind` exactly as data-model.md § Review prompt state lists the `otherInteraction` kinds (`button`, `settings`, `share`, `gallery`, `takePicture`, `lensSwitch`, `zoomPan`, `lockedClassifier`, `retry`, `premium`); export from `packages/core/src/review/index.ts` (makes T097 pass)
- [X] T108 [P] [US7] Implement `src/adapters/review/store-review.ts` (`createStoreReview`) (makes T098 pass)
- [X] T109 [US7] Implement `src/ui/review/review-interactions.ts` and wire `ReviewTrigger`, `ReviewPort` and `ReviewInteractions` into `src/ui/app-services.ts` (makes T099 and T104's services part pass)
- [X] T110 [US7] Report interactions from every call site in contracts/review.md § Wiring: `src/ui/live/LiveScreen.tsx`, `src/ui/live/BottomBar.tsx`, `src/ui/live/ClassifierPicker.tsx`, `src/ui/still/StillScreen.tsx`, `src/ui/settings/SettingsButton.tsx`, `src/ui/premium/PremiumIndicator.tsx`, `src/ui/premium/PremiumScreen.tsx` (makes T100 pass)
- [X] T111 [US7] Implement `src/testing/fake-review.ts`, `src/testing/review-test-controls.tsx` and same-export stubs `src/testing-stub/fake-review.ts`, `src/testing-stub/review-test-controls.tsx`; render the controls in the live and still diagnostics strips (makes T101 pass)
- [X] T112 [US7] Add the three launch arguments to `src/adapters/launch-args.ts` (makes T102 pass) and the `fake-review` surface to `scripts/verify/release-guard/surfaces.json` per contracts/test-launch.md (makes T103 pass)
- [X] T113 [US7] Add the `settings-in-app-review` switch to the Privacy group of `src/ui/settings/SettingsScreen.tsx` (makes T104's screen part pass); run `settings-review.yaml` in CI on both platforms — code done; CI run pending (T117)

**Checkpoint**: all seven stories independently testable.

---

## Phase 10: Polish and cross-cutting concerns

- [X] T114 [P] Complete `src/ui/settings/settings-screen.test.tsx` so the rendered group and row set equals contracts/settings-ui.md § Layout exactly, in order, in `en` and `es` (FR-002, FR-003, SC-007, SC-008: every setting at most two taps from the camera screen); fix `SettingsScreen.tsx` if it differs
- [X] T115 [P] Add `settings-back`, `privacy-back`, `licenses-back`, `license-back`, `about-back` checks (control present and system back works) to the screen tests of `src/ui/settings/*.test.tsx`; fix screens that lack them (contracts/settings-ui.md § Routes)
- [X] T116 Run `npm run typecheck`, `npm run lint`, the quickstart §2 Jest commands, `npm run licenses:generate` and `npm run verify:fast`; fix every failure in code, not tests
- [x] T117 Push the branch and run the full CI gate of `.github/workflows/ci.yml` (`build-android`, `build-ios`, `e2e-android`, `e2e-ios`, `golden-*`, `release-guard`) with a single watcher polling no more often than every 2 minutes; complete T024's share reference recording from that run; fix until green on both platforms — PENDING (iteration 1): the pipeline pushes and runs CI after this stage — Done: `gate` PASS on 0afd899 (run 50565567396 after re-running a 16 KB `live-age` timing flake; dispatched run 50573378561 also PASS). T024 iOS half still open (see T024).
- [x] T118 Record the validation run (CI run ids, flows passed per platform, share reference change) under "Validation log" in `specs/007-settings-privacy-licenses/research.md`, and mark this file's tasks done — PENDING (iteration 1): after T117 — Done: recorded under "Validation log" in research.md.

---

## Dependencies and execution order

### Phase dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup; blocks every story.
- **US1 (Phase 3)**: after Foundational. Creates `SettingsScreen`, dialogs and the gear that every later story extends.
- **US2 (Phase 4)**: after US1 (extends `NumberDialog` and `SettingsScreen`).
- **US3, US4, US5, US6 (Phases 5-8)**: after US1; independent of each other apart from edits to the same `SettingsScreen.tsx` and `settings-screen.test.tsx` (serialize those edits). US4's `still-reclassify` step needs US1's still-screen gear.
- **US7 (Phase 9)**: after US1 (Settings switch, gear interaction); T110 touches the same live/still/premium files as other stories, so run it after their edits land.
- **Polish (Phase 10)**: after all stories.

### Within each story

- Tests first, failing; then core; then adapters and config; then UI; then the Maestro flow in CI.
- Core modules before the UI that calls them (T014-T017 before T032-T034; T056 before T059; T081-T082 before T085 and T089; T107 before T109).

### Parallel opportunities

- Phase 2 tests T004-T013 together; then T014, T015, T020, T021, T023 together; then T016 → T017 → T022; T018 → T019.
- Per story, all `[P]` test tasks together.
- US3, US4, US5 and US6 in parallel once US1 is done (serializing `SettingsScreen.tsx` edits).
- US5's generator work (T081-T088) is independent of every UI task.

## Parallel example: Phase 2

```text
Task: T004 definitions.test.ts   Task: T005 parse.test.ts   Task: T006 convert.test.ts
Task: T007 controller.test.ts    Task: T008 boxWidthPt tests Task: T009 file-preferences.test.ts
Task: T010 decimal-separator     Task: T011 overlay/composer Task: T012 app-services  Task: T013 i18n
then
Task: T014 definitions.ts  Task: T015 parse.ts  Task: T020 readAllSync  Task: T021 decimal-separator.ts
Task: T023 strings
then T016 → T017 → T022; T018 → T019
```

## Parallel example: User Story 5

```text
Task: T072 merge.test.ts  Task: T073 attributions.test.ts  Task: T074 generate.test.ts
Task: T075 assert-bundled.test.ts  Task: T076 licenses check test  Task: T077 plugin config test
Task: T078 licenses screens test   Task: T079 prepare + e2e-flows
then T081 / T082 → T083 / T084 → T085 → T086 / T087 / T088 → T089 → T090
```

## Implementation strategy

### MVP first (User Story 1)

Phases 1-3 replace 002's constant settings with stored ones and give users the appearance settings
they actually touch, persisted across restarts and language changes. Stop and validate:
`npm run verify:fast` and `settings-appearance.yaml` in CI.

### Incremental delivery

1. US1 → Settings, appearance, persistence (MVP).
2. US2 → validated numeric entry and analysis time.
3. US3 → privacy notice, hosted policy, manifest, release checklist (release blocker).
4. US4 → performance mode on live and still.
5. US5 → generated licences and credits with build checks.
6. US6 → Premium Status and About.
7. US7 → review prompt with opt-out.
8. Polish → full verify, CI on both platforms, validation log.

## Notes

- Never weaken, skip or delete a test or check to make it pass; fix the code, or state explicitly why
  a test is wrong per the spec. The `boxWidthPx` → `boxWidthPt` test edits and re-recorded share
  references follow FR-010 and are named in the pull request.
- No contact email, store credential, signing material, model file or fixture image is committed;
  test builds use `privacy@example.invalid`. `src/licenses/licenses.generated.json` is gitignored.
- Store declarations (App Store privacy label, Play Data safety, policy URL in both consoles) and
  `FACEBREAK_PRIVACY_EMAIL` are maintainer touchpoints before the first store release (A-30,
  quickstart §5); they do not block this feature.
- The native repository is only read.
