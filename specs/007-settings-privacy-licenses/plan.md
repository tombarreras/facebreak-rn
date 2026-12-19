# Implementation Plan: Settings, Privacy Notice, Licenses, and In-App Review

**Branch**: `007-settings-privacy-licenses` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/007-settings-privacy-licenses/spec.md`

## Summary

Replace 002's constant settings with stored ones: a Settings screen (reached from the live and still
screens) holding box line width, box colour, font colour, font size, performance mode, analysis time,
Premium Status (006), the In-app review switch, the privacy notice, the open-source licenses and
About. Values are stored as stable keys in 003's `preferences.json`, validated in the core, and feed
the overlay, detector and averaging through 002's existing `SettingsSource`. Add a bundled privacy
notice with a GitHub Pages copy built from the same source, the iOS privacy manifest and the store
answers; a licence list generated at build time from the real JS, Gradle and CocoaPods trees plus an
attribution record for icons and models, with a check that fails the build; About with the running
version and 003's disclaimer; and the native review-prompt rules as a pure state machine on both
platforms.

Technical approach ([research.md](research.md)):
- **Core**: `settings/` (definitions, parsing, conversion, `SettingsController` implementing 002's
  `SettingsSource`), `review/` (`ReviewTrigger` with injected clock), `licenses/` (merge, validate,
  attribution coverage), `privacy/` (notice sections). Each with Jest tests.
- **Storage**: `preferences.json` keys `settings.*` and `review.*`, read synchronously at start (A-7, A-8).
- **Units**: box width in points (FR-010), so `boxWidthPx` becomes `boxWidthPt`; share goldens are
  re-recorded and the change is called out (A-6).
- **Review**: `expo-store-review` 58.0.3 behind a `ReviewPort`; every non-classifier control reports
  an interaction (§5).
- **Licences**: Node generator + config plugin hooks (Gradle task, Xcode phase) writing a gitignored
  JSON that Metro bundles (§4).
- **Privacy**: core notice → native screen and static Pages page (A-16, A-18); contact email from
  the build environment (A-17).
- **Tests**: fake review service and clock (new release-guard surface), diagnostics fields, seven
  Maestro flows on the fake camera, repo tests for the privacy re-check rule and Pages workflow.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 for scripts; Groovy (one Gradle script)
for the Android licence report. No new Kotlin or Swift.

**Primary Dependencies**: existing: Expo SDK 58 (`expo` 58.0.26), React Native 0.88.1, React 19.3.0,
`expo-router` 58.0.32, `expo-file-system` 58.0.14, `expo-constants` 58.0.16, `expo-linking`,
`@expo/vector-icons` 15.1.1, `react-native-launch-arguments` 4.1.1, 002's `SettingsSource`, 003's
`PreferenceStore`/`FilePreferenceStore`, 006's `PremiumController` and `openPremium()`. New (pinned):
`expo-store-review` 58.0.3 (A-14), `expo-application` 58.1.2 (A-15). The generator parses the
CocoaPods acknowledgements plist with `@expo/plist`, already in the tree through `expo`; if lint
forbids the transitive import, it becomes a devDependency pinned to the version `expo` resolves.

**Storage**: `preferences.json` (003) gains `settings.*` and `review.firstLaunchAt` /
`review.lastRequestAt`; nothing else. The licence list is a build-time bundled JSON.

**Testing**: Jest 30.5.2 (core in Node; app with `jest-expo`; scripts; repo tests), Maestro flows
on the fake camera on Android and iOS in CI, release guard (`fake-review`), `app-config` tests,
`licenses` verify check, built-app licence assertion. Share goldens re-recorded (A-6).

**Target Platform**: Android (minSdk 26; CI emulator API 35 and the 16 KB lane) and iOS 16.4+ (Expo
58 minimum; CI simulator). All device work runs in CI.

**Project Type**: mobile app (Expo, CNG) with the `@facebreak/core` workspace package.

**Performance Goals**: settings applied on the first frame after leaving Settings (SC-001; one
synchronous `get()` on focus, already 002's path); start-up read < 5 ms (one small file, as 006);
licence list of a few hundred entries rendered with `FlatList` (no jank); review evaluation O(1).

**Constraints**: no network except store APIs (the notice is bundled; the policy link uses the system
browser); no ads/analytics/tracking; no `.so` added (16 KB lane); no new permission; fake review and
clock never in production (FR-075); settings never migrate from native (FR-008).

**Scale/Scope**: 4 core folders (~12 modules), 2 adapters (review, decimal separator) + 1 adapter
change (`readAllSync`), 5 routes, ~8 components, ~70 strings, 1 config plugin, 1 Gradle script, 3
scripts (generate, assert-bundled, build-page), 1 verify check, 1 workflow, 1 release-guard surface,
3 launch arguments, 7 new + 1 changed Maestro flows, 2 repo tests.

No NEEDS CLARIFICATION remains: clarify assumptions A-1 to A-5 and plan assumptions A-6 to A-30 in
[research.md](research.md) settle every open point.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, plan and tasks before production code; behaviour changes update the spec first | `spec.md` is clarified (Session 2026-12-19, A-1 to A-5) with its checklist. The plan adds no behaviour beyond it; interpretations (units, storage, separators, picker-open not an interaction, clock clamping, 1 s delay, Pages from this public repo, email at build time, licence sources, icon credits, `es` for the language step) are A-6 to A-30, each tied to a requirement. The box-width unit change follows FR-010, which the maintainer decided in the spec | PASS |
| **II. Pure TypeScript Core** | Logic in the core; no RN/Expo/native imports; Jest in Node; thin adapters; every core module tested | Defaults, validation, parsing, conversion, the settings controller, the review state machine, licence merging/validation/attribution coverage and the notice structure live in `packages/core/src/{settings,review,licenses,privacy}/`, each with `*.test.ts`. Adapters only read files, call `expo-store-review`/`expo-application`/`Linking`, and render. `core-boundary` enforces imports | PASS |
| **III. Injectable Camera Pipeline** | Injected frames through the same interface; camera features testable without a camera | No camera change. Every flow runs on the fake camera; settings reach the pipeline through 002's `SettingsSource`; the review prompt's service and clock are injected the same way | PASS |
| **IV. Golden-Output Model Tests** | Shipped models have golden tests; intentional golden changes called out | No model, runtime, preprocessing or postprocessing change; model, pipeline and display goldens unchanged. 005's share references change because the default box line becomes 5 pt instead of 5 px (FR-010); re-recorded with `record-references`, justified by FR-010 and named in the pull request (A-6) | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow for its primary scenario; fake camera only; passes on iOS and Android | Seven flows cover US1–US7's primary scenarios plus SC-007; `still-reclassify` gains 004's deferred Settings step; all on the fake camera, Android and iOS. iOS cannot toggle airplane mode, so US3 runs offline on Android and online on iOS, as 002's `live-offline` (the notice has no network path at all) | PASS |
| **VI. No Secrets in the Repository** | No keys, keystores, profiles, credentials, `.env*` | Nothing secret is added. The contact email is not a secret but is still supplied at build time (A-17); the Pages workflow uses the built-in `GITHUB_TOKEN` with `pages: write`; no new secret | PASS |
| Tech constraints | Expo + TS strict; platform code behind shared interfaces; on-device; Jest + Maestro; entertainment framing | `ReviewPort` hides Play/StoreKit; licence hooks are per platform behind one generator; About shows 003's entertainment and Ancestry lines (FR-060) | PASS |
| Privacy | No ads/analytics/tracking SDKs; data stays on device; network only for store purchase APIs; no consent form | The notice states exactly this; no consent/usage/ads entries (FR-003, SC-007); `expo-store-review` uses the store app/OS, not the app's network (A-14); the privacy manifest declares no tracking/collection (A-29); a repo test forces a privacy re-check for every new dependency (A-28) | PASS |
| Release & migration | App ID, versionCode, product ID unchanged; settings need not migrate | No ID change; native SharedPreferences are not read (FR-008); premium status untouched | PASS |
| Workflow & gates | Constitution Check; typecheck, lint, Jest, golden, Maestro gates | This section; the new `licenses` check joins `verify:fast`/CI `static`; flows join the device lanes | PASS |
| Delegated reviews | Maintainer review steps done by the agent and recorded | English Settings, privacy, About and licence wording reviewed and recorded in research.md "Delegated reviews". Legal sign-off is not claimed; store declarations are listed as maintainer actions (A-30) | PASS |

**Result**: no violations. No exception is needed.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- `settings-core.md`, `review.md`, `licenses-build.md` and `privacy.md` define plain TypeScript
  modules and ports; the UI and scripts only call them (II);
- the live/still sessions keep consuming `SettingsSource`; no camera code changes (III);
- the only golden change is the share references' stroke width, called out (IV);
- each story maps to a flow in `test-launch.md` and a row in `quickstart.md` §4 (V);
- `fake-review` is a registered release-guard surface with stubs; no secret or credential appears in
  any contract (VI, FR-075).

Still PASS. Known risks, tracked and not exceptions:
- **Gradle POM resolution** differs between AGP versions; if `ArtifactResolutionQuery` misses POMs
  for some Google artifacts, the known-licences table maps them by group (A-20) and the generator
  still fails on anything unknown.
- **Licence list size**: the Android runtime classpath has ~150 artifacts; the list is grouped and
  virtualised; the JSON adds roughly 1–2 MB of text to the bundle, acceptable.
- **Real review prompt is not exercised in CI**: the OS decides whether to show it; the fake records
  requests, and quickstart §5 is a manual spot check.
- **Pages enablement** may need the maintainer (A-16); the app ships the URL as a constant either way.

## Project Structure

### Documentation (this feature)

```text
specs/007-settings-privacy-licenses/
├── spec.md
├── plan.md              # this file
├── research.md          # A-1..A-30, §1-§7, delegated reviews
├── data-model.md        # settings keys, controller, review state, licence and attribution records
├── quickstart.md        # validation guide
├── contracts/
│   ├── settings-core.md   # core settings API, storage adapter change
│   ├── review.md          # review trigger, port, wiring
│   ├── settings-ui.md     # routes, layout, dialogs, About, Licenses, strings
│   ├── privacy.md         # notice, config, Pages page, privacy manifest, store answers
│   ├── licenses-build.md  # generator, native hooks, attribution check, built-app assertion
│   └── test-launch.md     # fake review, launch arguments, diagnostics, Maestro flows
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

New (+) and changed (~) paths; everything else is as 001–006, 009 and 010 left it.

```text
app.config.ts                        ~ privacy URL/email extra, ios.privacyManifests, withLicenseReport plugin
plugins/with-license-report.ts       + config plugin (Gradle apply + task deps; Xcode build phase)
app/settings/                        + index.tsx, privacy.tsx, licenses.tsx, license/[id].tsx, about.tsx
assets/attributions.json             + icon and model credits (FR-051, FR-052)
docs/release-checklist.md            + § Privacy (FR-042 to FR-044)
.github/workflows/privacy-policy.yml + Pages deploy of the policy page only
package.json                         ~ expo-store-review 58.0.3, expo-application 58.1.2;
                                       licenses:generate script; prepare runs it
.gitignore                           ~ src/licenses/*.generated.json

packages/core/src/
├── settings/                        + definitions, parse, convert, controller, index (+ tests)
├── review/                          + trigger, index (+ tests)
├── licenses/                        + schema, merge, attributions, index (+ tests)
├── privacy/                         + notice, index (+ tests)
├── live/settings.ts                 ~ boxWidthPx → boxWidthPt; comment points to settings/
├── share/{snapshot,compose}.ts      ~ boxWidthPt; strokeWidth = boxWidthPt × scale
├── i18n/messages.ts, en.ts, es-*.ts ~ settings.*, privacy.*, about.*, licenses.* keys
└── index.ts                         ~ exports

src/
├── adapters/storage/file-preferences.ts  ~ readAllSync()
├── adapters/review/store-review.ts       + (+ test)
├── adapters/locale/decimal-separator.ts  + (+ test)
├── adapters/launch-args.ts               ~ review, reviewFirstLaunchAgoMin, reviewAppStartAgoMin
├── config/built-features.ts              ~ settings
├── config/privacy-config.ts              + reads extra
├── licenses/licenses.generated.json      (generated, gitignored)
├── testing/                              + fake-review.ts, review-test-controls.tsx (+ tests)
│                                         ~ test-diagnostics.tsx (overlay-style, detector-mode, averaging-window-s)
├── testing-stub/                         + stubs for the two new modules
├── ui/app-services.ts                    ~ SettingsController, ReviewTrigger, ReviewPort, ReviewInteractions
├── ui/settings/                          + SettingsScreen, SettingRow, ChoiceDialog, NumberDialog,
│                                           PrivacyScreen, LicensesScreen, LicenseDetailScreen, AboutScreen,
│                                           SettingsButton (+ tests)
├── ui/review/review-interactions.ts      + (+ test)
├── ui/live/                              ~ LiveScreen (gear, interactions), FaceBoxOverlay (points),
│                                           live-environment (stored settings)
└── ui/still/                             ~ StillScreen (gear, interactions), still-environment

scripts/licenses/                    + generate.ts, assert-bundled.ts, android-licenses.gradle,
                                       known-licenses.json, texts/*.txt, privacy-reviewed.json (+ tests, fixtures)
scripts/privacy/build-page.ts        + (+ test)
scripts/verify/checks/licenses.ts    + fast check; ~ index.ts, check-ids; build-android/ios call assert-bundled
scripts/verify/release-guard/surfaces.json  ~ fake-review
tests/repo/                          + privacy-review.test.ts, privacy-workflow.test.ts; ~ e2e-flows.test.ts
e2e/flows/                           + settings-appearance, settings-numeric, settings-privacy,
                                       settings-detection, settings-licenses, settings-about, settings-review
                                     ~ still-reclassify (Settings step, 004 A-16)
golden/references/share/             ~ re-recorded (A-6)
```

**Structure Decision**: keep the single Expo app plus `packages/core`. Settings, review, licences and
privacy each get a core folder next to `live/`, `still/`, `share/` and `premium/`; screens go under
`app/settings/` and `src/ui/settings/`; test-only code follows the `src/testing/` + stub pattern; build
tooling goes under `scripts/` like 001's verify and 003's i18n importer. No new native module.

## Implementation notes for tasks

Order that keeps the gate green at each step:
1. Core `settings/` + tests; `boxWidthPx` → `boxWidthPt` across live/still/share (record new share
   references in the same change, A-6); `readAllSync`; `SettingsController` replaces
   `CONSTANT_SETTINGS` in `AppServices` (defaults identical, so flows stay green).
2. Strings; Settings screen, dialogs, gear on both top bars, `BUILT_FEATURES` `settings`; Premium
   Status row; app Jest tests (row set, no retired entries, dialogs, announcements).
3. Diagnostics fields; `settings-appearance`, `settings-numeric`, `settings-detection`,
   `settings-about` flows; `still-reclassify` Settings step.
4. Core `review/`; adapter; `ReviewInteractions` wiring at every control; fake review + controls +
   stubs + surface + launch arguments; `settings-review` flow.
5. Core `privacy/`; privacy screen; config (URL, email, manifest) and tests; `build-page.ts`;
   Pages workflow and repo test; release checklist; `privacy-reviewed.json` + repo test;
   `settings-privacy` flow.
6. Core `licenses/`; generator; `attributions.json`; `licenses` verify check; config plugin + Gradle
   script + Xcode phase; `assert-bundled`; Licenses screens; `settings-licenses` flow.
7. Full CI on both platforms; record the run under research.md "Validation log".

## Complexity Tracking

No constitution violation. Added complexity, justified:

| Addition | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Build-time licence generator with Gradle and Xcode hooks | FR-050/FR-053: the list must come from the real JS and native trees and fail the build | A committed list needs hand edits and drifts; Google's plugin is Android-only |
| A static Pages page built from the core notice | FR-041: hosted policy that says the same as the app | A hand-written page drifts from the in-app text |
| Fake review service and clock (test surface) | FR-075, Principle V: Maestro must observe requests without waiting an hour | Real prompts are invisible to automation and limited by the OS |
| Box width unit change with re-recorded share goldens | FR-010 (maintainer decision): same look on every density | Keeping pixels contradicts the spec |
