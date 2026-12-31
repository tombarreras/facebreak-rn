# Research: Settings, Privacy Notice, Licenses, and In-App Review

## Assumptions

Recorded by the unattended clarify stage on 2026-12-19 (constitution v1.3.0, "Autopilot"). Each is
also encoded in `spec.md` under Clarifications, Session 2026-12-19.

- **A-1 Review streak saturates at 6.** Native `Review.kt` caps the count at 6 and re-checks the time
  rules on every later change, so a streak that reached 6 too early still triggers once the rules are met.
  Ported as-is (FR-070).
- **A-2 Backgrounding does not reset the streak.** Native resets only on taps of other controls, never
  in `onPause`/`onResume`. A cold start begins a new session (FR-071, FR-072).
- **A-3 Numeric settings use a text field.** Native uses `EditTextPreference` (`numberDecimal`); the
  spec's Maestro scenario types "abc", which a slider cannot express. The earlier "slider is acceptable"
  assumption was removed (FR-016a).
- **A-4 More than one decimal place is refused, not rounded** (FR-010). Native has no rule; refusal
  matches FR-017 and keeps validation predictable.
- **A-5 Privacy contact is one configured email** matching the store listings' developer contact
  (FR-040). The address itself is a release-time configuration value; it does not block planning or
  implementation, and the release checklist confirms it.

Plan-stage assumptions (2026-12-19, unattended plan stage). Each settles a point the spec leaves to
the plan or a conflict between sources; the native app was preferred wherever it has an answer.

- **A-6 Box line width is in points, and the share goldens change** (FR-010; §3). FR-010's explicit
  maintainer decision (dp/pt) wins over the spec's older Assumption ("whatever unit 002 uses"). 002's
  `FaceBoxOverlay` divides the width by `PixelRatio` (device pixels, as native); 007 renames
  `LiveSettings.boxWidthPx` to `boxWidthPt` and draws it unscaled. 005 FR-011 says the shared image
  uses the on-screen line width, so the share composer's stroke becomes `boxWidthPt × scale` instead
  of `boxWidthPx × scale / pixelRatio`, and every share golden reference under
  `golden/references/share/` is re-recorded with the `record-references` workflow. This is an
  intentional golden change, called out in the pull request (Principle IV's rule applied to 005's
  goldens). The shadow offset and corner radius stay as 002 defined them.
- **A-7 Settings live in 003's `preferences.json`** (FR-004 to FR-006; §2). One file already holds the
  saved classifier; settings join it under `settings.*` keys with string values. The file's own
  `version: 1` is the settings record's format version; new settings add keys without a version bump,
  and unknown keys are ignored (downgrade edge case). Native SharedPreferences are never read (FR-008).
- **A-8 Settings are read synchronously before the first frame** (FR-005, SC-002). The adapter gains
  `readAllSync()` (`File.textSync`, as 006's entitlement cache), so the overlay never draws one frame
  with defaults and then jumps. A failed write keeps the new value for the session and is not shown
  to the user (same rule as 003's selection, research A-4 there).
- **A-9 Locale decimal separator** (FR-010). The adapter takes the separator from
  `Intl.NumberFormat(locale).formatToParts(1.1)` and passes it to the core parser, which accepts
  either "." or that separator, an optional single decimal digit, and surrounding whitespace. Grouping
  separators, signs, exponents and more than one decimal digit are refused.
- **A-10 Choosing the current value is not a change.** Selecting the already-selected colour, size or
  mode, or confirming the same number, writes nothing and does not restart averaging.
- **A-11 Opening the classifier picker is not an interaction** (FR-071). Native counts only
  `onItemSelected`, and Android's spinner neither fires nor resets on open/dismiss or on reselecting
  the current item. So opening and dismissing the picker, and picking the current classifier, neither
  count nor reset the streak. Picking a locked classifier resets it (spec Edge Cases).
- **A-12 A clock moved backwards is clamped and persisted** (Edge Cases). When a stored first-launch
  or last-request time is later than now, it is replaced by now and written back, so the hour is
  measured from the moment the change was noticed: never early, never blocked forever.
- **A-13 Review request is delayed 1 s, as native** (`Review.kt` posts the flow after 1000 ms). The
  request counts at trigger time (streak reset, last-request time written), whether or not the OS
  shows anything (FR-074).
- **A-14 The review library is `expo-store-review` 58.0.3** (§5). It wraps Play In-App Review and
  StoreKit's review request with no other network use and no `.so`. The Play review flow is IPC to
  the Play Store app, and StoreKit's is handled by the OS; the app itself opens no connection, so the
  constitution's "network only for store purchase APIs" rule still holds. Recorded in the privacy
  notice as the store's own handling.
- **A-15 Version and build come from `expo-application` 58.1.2** (FR-060):
  `nativeApplicationVersion` and `nativeBuildVersion` of the running binary, not the JS config.
- **A-16 The policy is published from this repository with GitHub Pages** (FR-041; §6). The spec
  assumed a private repository; `tombarreras/facebreak-rn` is public now. A Pages workflow uploads an
  artifact that holds only the rendered policy page, so nothing else in the repository is published
  by Pages. URL: `https://tombarreras.github.io/facebreak-rn/privacy/`. Enabling Pages with the
  "GitHub Actions" source on a public repository is free; the implement stage does it with `gh api`
  if it has the permission, otherwise it is a maintainer touchpoint before the first store
  submission (not a blocker for this feature: the app and its tests use the URL as a constant).
- **A-17 The contact email is a build-time value** (FR-040, clarify A-5). `FACEBREAK_PRIVACY_EMAIL`
  is read by `app.config.ts` into `extra.privacyContactEmail` and by the Pages workflow from a
  repository variable of the same name. A production prebuild fails without a valid address (like
  006's Play key); test and development builds use `privacy@example.invalid`. Not a secret.
- **A-18 One source for the notice and the hosted policy** (FR-041). The notice is a structured
  document in the core (`privacy/notice.ts`, sections of message keys); the app renders it as native
  text and `scripts/privacy/build-page.ts` renders the same sections to static HTML for Pages. A Jest
  test checks the rendered page contains every section's text, so the two cannot drift.
- **A-19 Licence list: JS from `package-lock.json`, native from the build** (FR-050; §4). JS: every
  non-dev package in the lockfile (the resolved production tree), minus the workspace and local
  modules (first-party). Android: a Gradle task applied by a config plugin resolves
  `releaseRuntimeClasspath` and reads each POM's `<licenses>`. iOS: CocoaPods'
  `Pods-<target>-acknowledgements.plist` (full text per pod) plus versions from `Podfile.lock`. The
  generator merges them with `assets/attributions.json` into `src/licenses/licenses.generated.json`
  (gitignored), which Metro bundles. `npm run prepare` writes a JS-only version so Jest and
  `expo start` work; native builds overwrite it before the bundle step.
- **A-20 Licence text for licences without a file** (FR-054). When a package ships no licence file,
  the text comes from a committed SPDX text for its declared identifier
  (`scripts/licenses/texts/<SPDX>.txt`). Google's proprietary SDK terms (ML Kit, Play services, Play
  Billing, Play Review) are mapped by POM URL in `scripts/licenses/known-licenses.json` to a short
  attribution text with the terms URL, as Google's own OSS-licences screen does. Anything else with no
  identifiable licence fails the generator, naming the component (FR-053).
- **A-21 Model attribution** (spec Assumptions). All 14 classifier models contain
  `efficientnet-lite0` (TensorFlow Lite Model Maker's default base). Their record states: trained by
  Thomas J. Barreras on top of EfficientNet-Lite0 weights by the TensorFlow authors, Apache-2.0. The
  face detector is ML Kit's, inside its package, credited by the native licence list.
- **A-22 Icon attributions** (FR-052). The native `icon attributions.txt` names both Flaticon icons.
  `ic_premium` and `ic_premium_pending` are the crown (Freepik); `ic_free` is the face-id glyph
  (inipagistudio). This corrects 006 A-18's "maintainer's own artwork": they are derived from the
  Flaticon icons. The settings gear is `MaterialIcons` from `@expo/vector-icons` (Apache-2.0, in the
  package list). A launcher icon added later must match an attribution entry or the check fails.
- **A-23 Languages for AC4 and SC-002** (US1 AC4). Only `en` and `es` exist until 008; the Maestro
  step relaunches with `locale: es` instead of German and asserts the Spanish label. Spanish setting
  labels come from the native `values-es/strings.xml`; strings new in 007 are English-only until 008
  (the Spanish locale falls back to English for them, as for 006's strings).
- **A-24 Overlay style is observed through test diagnostics** (US1 Maestro). The test-only
  diagnostics strip gains `overlay-style` (`color=red width=12 text=yellow size=veryLarge`) and
  `detector-mode` (`fast`/`accurate`) and `averaging-window-s`; production renders nothing. A
  screenshot comparison would be platform- and density-specific; the stable keys are not.
- **A-25 Fake review service and clock** (FR-075). `src/testing/fake-review.ts` records requests and
  owns a clock offset; launch arguments `reviewFirstLaunchAgoMin` and `reviewAppStartAgoMin` seed the
  clock, a hidden `test-review-advance-hour` button moves it, and `review-requests` shows the count.
  It is a new release-guard surface `fake-review` (marker `FACEBREAK_FAKE_REVIEW`) with a stub.
- **A-26 Settings entry on both screens' top bar** (FR-001, SC-008). A gear at the top end corner of
  the live screen (002 reserved `settings` in `topBarEntries`) and the still screen. Every setting is
  then at most 2 taps away: gear, then entry (the entry opens its dialog in place).
- **A-27 Choice and number dialogs, not sub-screens** (FR-016a). Colour, size and mode open a modal
  list with radio rows; numbers open a modal with a text field (`decimal-pad` / `number-pad`) and
  Cancel / OK. Native uses the same dialogs (`ListPreference`, `EditTextPreference`). Leaving
  Settings by Back or gesture keeps confirmed values (FR-023); an unconfirmed dialog is discarded.
- **A-28 Release checklist lives in the repository** (FR-044). `docs/release-checklist.md` gets the
  privacy items (notice, policy URL, contact email, App Store label, privacy manifest, Data safety
  form) and a rule to re-check them when a dependency that touches network, storage or identifiers
  is added. A repo test fails when `package.json` gains a dependency not listed in
  `scripts/licenses/privacy-reviewed.json`, so the re-check cannot be forgotten.
- **A-29 iOS privacy manifest** (FR-043). Expo 58 generates `PrivacyInfo.xcprivacy` from
  `ios.privacyManifests` in the app config: `NSPrivacyTracking: false`, empty tracking domains and
  collected data types, and the required-reason API entries the SDK and libraries need (UserDefaults
  CA92.1, file timestamp C617.1, system boot time 35F9.1, disk space E174.1). A test checks the config.
- **A-30 Store declarations are maintainer actions** (FR-042, FR-043). Entering the URL and filling
  the App Store privacy label and the Play Data safety form need the store accounts; the plan supplies
  the exact answers (contracts/privacy.md § Store declarations) and the release checklist. They do
  not block planning or implementing this feature.

Tasks-stage assumptions (2026-12-19, unattended tasks stage).

- **A-31 Models are matched by name, and their files by the same record** (FR-051). `assets/models/`
  is gitignored and absent in CI's `static` lane, so model coverage uses the names in
  `golden/models.lock.json`; the `facebreak-models` record also lists `files:
  ["assets/models/*.tflite"]` so a checkout with private assets fetched still has every file under
  `assets/` matched exactly once.
- **A-32 The `js-only` licence list is caught by `assert-bundled`, not the release guard.**
  data-model.md says the release guard fails a production bundle with `platform: 'js-only'`, but
  contracts/licenses-build.md § Built-app assertion explains that the guard scans an `expo export`
  bundle, which only ever has the js-only list. The contract wins: `assert-bundled` checks built APKs
  and apps; the release guard is not changed for licences.
- **A-33 Share references are re-recorded with 005's `golden:record-share`** (A-6). The plan names
  the `record-references` workflow, but share references are recorded from the device lanes' CI
  artifacts with `npm run golden:record-share -- --from <dir>` (005 T081); that is the mechanism used.
- **A-34 Settings rows arrive with their story.** US1 builds the screen with the Display group (and
  the number dialog's accept path, which its Maestro flow needs for width 10); US2 adds refusals and
  Analysis time; US3 Privacy; US4 Performance mode; US5 Licenses; US6 Premium Status and About; US7
  the In-app review switch. The "row set equals the layout table" test is completed in Polish, while
  the "no retired entry" assertion (FR-003) holds from US1 on.
- **A-35 Implementation-stage assumptions (iteration 1).** Decisions made while building, none of
  which changes a requirement:
  - Each Settings row shows its current value as a sibling `Text` with testID `<row>-value`, so
    Maestro can read the value without parsing the row's whole accessibility label.
  - The choice and number dialogs render inside the Settings screen (A-27), not as separate routes;
    the number dialog sits at the top of the screen so the keyboard never covers OK.
  - `ReviewTrigger.sessionStarted(at?)` takes an optional start time so the test seam can seed
    `reviewAppStartAgoMin`; production passes nothing and the trigger reads its clock.
  - The fake review controls (`review-requests`, `review-streak`, `test-review-advance-hour`) are
    rendered in the existing tappable test-controls area of both screens, next to the fake store
    controls, and are absent from production by the release guard (`fake-review` surface).
  - Share is counted through 005's `InteractionCounter`, which now reports each counted share to the
    review trigger as `share`, so a share is never counted twice.
  - "The classifier changed" is decided in `AppServices.choose` (the selected id before and after),
    because only there are the saved selection and the premium lock both known; a locked choice
    counts as an interaction that opens Premium, not as a change.
  - The decimal separator for the number dialog comes from `Intl.NumberFormat` for the app's
    locale, falling back to "." when Intl is missing; both "." and the locale separator are accepted.
- **A-36 Empty pod licence texts fall back to the SPDX text.** Some pods' acknowledgements give a
  licence type with an empty text; when the type is a known SPDX id the bundled
  `scripts/licenses/texts/<id>.txt` is used, as A-20 does for npm packages.
- **A-37 The contact email is enforced at prebuild, not at config evaluation** (A-17). A production
  `app.config.ts` evaluation without `FACEBREAK_PRIVACY_EMAIL` uses the placeholder so `expo export`
  (release guard) and `expo config` still work; the Android manifest and iOS Info.plist mods throw
  for a production prebuild without a valid address, without echoing the value. Two 006 tests of the
  production and debuggable configs now set the variable (named spec change, FR-040).
- **A-38 Implementation notes for licences.** (a) `scripts/licenses/generate.test.ts` builds a
  temporary fixture repository at test time instead of committing `scripts/licenses/__fixtures__/`,
  because fixture `node_modules` directories are gitignored. (b) The release bundle is Hermes
  bytecode, so `assert-bundled` looks for the generated list's marker strings (the `generatedFrom`
  input and a platform entry id) rather than parsing JSON. (c) `settings-licenses.yaml` opens
  `@babel/code-frame` instead of `react-native`: it is near the top of the alphabetical list, so the
  flow does not scroll past hundreds of rows on slow emulators; it is an MIT npm entry like
  `react-native`, so the check (licence name and full text shown) is the same.
- **A-39 Pages enablement is left to the maintainer** (A-16, T061). Enabling Pages through
  `gh api repos/.../pages` was refused by the unattended run's permission policy, so the workflow is
  committed and the one-time "Settings → Pages → Source: GitHub Actions" step, plus the
  `FACEBREAK_PRIVACY_EMAIL` repository variable, are listed in `docs/release-checklist.md` § Privacy.
  The workflow's job has only `pages: write` and `id-token: write`; checkout of a public repository
  needs no `contents: read`.
- **A-40 Saved-selection tests look only at the selection key.** The review trigger now writes
  `review.firstLaunchAt` on the first session (FR-070, FR-072), so 003's US5 tests in
  `src/ui/live/classifiers-live.test.tsx` filter the store's writes to `selectedClassifier` before
  asserting them (named spec change; the assertions about the selection are unchanged).
- **A-41 ML Kit telemetry: what the app can switch off, and what it cannot** (FR-040, FR-043,
  SC-005; review finding on the privacy notice). Google's ML Kit data disclosures
  (developers.google.com/ml-kit/android-data-disclosure and /ios-data-disclosure) list per-install
  identifiers, device and app details, performance metrics and error codes as collected by the SDK
  for diagnostics and usage analytics, sent to Google over HTTPS, with no documented opt-out. The
  shipped bundled detector reaches Google two ways on Android: (1) datatransport ("Firelog"), and
  (2) Google Play services' `TelemetryLoggingClient` (referenced from the bundled
  face-detection classes), which hands events to the Play services process. Decision: `app.config.ts`
  `withoutDatatransportUploads` removes datatransport's `TransportBackendDiscovery` service
  (`tools:node="remove"`) for every variant. Checked against transport-runtime 3.1.8:
  `MetadataBackendRegistry` catches the missing service (NameNotFoundException, "Application info
  not found."), and the `Uploader` then deletes every queued batch ("Unknown backend for %s,
  deleting event batch") without a network call; ML Kit only enqueues events, so detection is
  unaffected. Path (2) and the iOS SDK (GoogleMLKit 8.0.0 via GoogleDataTransport) have no switch the
  app can set. The notice text, the store answers and the iOS privacy manifest are therefore left
  unchanged and **not** approved: making them accurate means either disclosing ML Kit diagnostics
  (which the constitution's Privacy principle forbids without an amendment, and which is a legal
  statement) or replacing the detector; both are the maintainer's decision, reported as a blocker.

- **A-42 Runs on one TFLite model are serialized** (CI run 50556538355). The live and still screens
  share one loaded model (004 research §8), and react-native-fast-tflite's `run()` invokes the
  interpreter on a native worker thread, so two overlapping runs crashed the app (SIGSEGV in
  `TfLiteInterpreterInvoke`, still-gallery on Android). `wrapModel` now chains runs on each model,
  one at a time; a failed run does not block the next. Results are unchanged (no golden change).
- **A-43 Settings flows scroll to rows below the first screen**. On the CI emulator (320x640 dp)
  the Face Detection and Prediction rows are below the fold, and Maestro's `assertVisible`/`tapOn`
  do not scroll, so settings-detection and settings-numeric scroll to the row's value first.
- **A-44 The Gradle licence task asks again for POMs that did not resolve** (CI run
  50577071805). On a docs-only commit, `build-android` failed with 86 of about 900 Maven
  components reported as having no identifiable licence, among them kotlin-stdlib, javax.inject
  and fbjni, whose POMs do declare one. The artifact resolution query had left their POMs out
  without saying why, so a download failure looked like a missing licence. The task now asks
  again for missing POMs (up to three rounds, 5 s and 10 s apart) and logs every component, POM
  or parent POM still unresolved with Gradle's reason. A component whose POM truly has no licence
  still fails the build (FR-053 unchanged). Checked locally: 900 entries.
- **A-45 ML Kit's diagnostics are disclosed, not removed** (2026-12-22, decided by the maintainer;
  resolves A-41). Google documents no way to turn ML Kit's metrics off (ML Kit terms; Android and iOS
  data disclosures, all features: device and app information, a per-installation identifier,
  performance metrics, API configuration, event types and error codes, "for diagnostics and usage
  analytics", HTTPS, not transferred to third parties). Detectors that send nothing (BlazeFace or YuNet
  through the app's TFLite runner, Apple Vision on iOS) would change every face box and break parity
  with the native app's goldens, so ML Kit stays. The notice now says "No ads or tracking", adds an
  ML Kit paragraph under Network use, and calls the store service "the only other network use"
  (FR-040 amended). The iOS privacy manifest declares Device ID, Performance Data, Other Diagnostic
  Data and Product Interaction, not linked, not tracking, purpose Analytics (FR-043 amended). The
  constitution's Privacy rule is amended to allow this one SDK's diagnostics (v1.4.0). The store
  forms are updated by the maintainer before release (docs/release-checklist.md). The
  `withoutDatatransportUploads` plugin stays: it removes one Android upload path at no cost.

## §1 Settings model in the core

**Decision**: `packages/core/src/settings/` holds the six value settings plus the review switch as
`SettingDefinition`s (key, kind, default, options or range), pure parse/validate/serialize functions,
the conversion to the overlay's `LiveSettings` (colour keys → hex, size keys → multiplier, mode key →
detector mode), and a `SettingsController` that implements 002's `SettingsSource` (`get`,
`subscribe`) plus `set(key, value)`. It is constructed from a snapshot (`Record<string, string>`) and
a writer port.

**Rationale**: FR-007 and Principle II; 002 already reads `SettingsSource` on focus and passes changes
to the pipeline (averaging restart, detector mode), so no screen logic changes.

**Alternatives**: a settings library (`react-native-mmkv`, AsyncStorage): a new native dependency and
a second storage file for seven values; rejected.

## §2 Storage

**Decision**: `FilePreferenceStore` (003) gains `readAllSync(): Record<string, string>`. Keys:
`settings.boxLineWidth`, `settings.boxColor`, `settings.fontColor`, `settings.fontSize`,
`settings.performanceMode`, `settings.analysisTime`, `settings.inAppReview`, `review.firstLaunchAt`,
`review.lastRequestAt` (data-model.md). Writes go through the existing serialized write chain.

**Rationale**: one file, already atomic enough for these values and covered by tests; a corrupt file
yields defaults per setting (FR-006).

## §3 Overlay units and colours

**Decision**: colour keys map to Android's `Color` constants, which native used: red `#FF0000`,
green `#00FF00`, blue `#0000FF`, yellow `#FFFF00`, black `#000000`, white `#FFFFFF`, darkGray
`#444444`, lightGray `#CCCCCC`, cyan `#00FFFF`, magenta `#FF00FF`, transparent `#00000000`. Font size
keys map to the FR-013 multipliers. Width in points (A-6).

## §4 Licences

**Decision**: `scripts/licenses/generate.ts` (Node, pure logic in `packages/core/src/licenses/`:
merge, dedupe by name+version, sort, validate) with three inputs (A-19) and one output. Build hooks:
Android `withLicenseReport` config plugin (applies `scripts/licenses/android-licenses.gradle`, whose
task runs before `preBuild` and every `createBundle*JsAndAssets`); iOS the same plugin adds a shell
build phase before "Bundle React Native code and images". Both run
`node scripts/licenses/generate.ts --platform <p> ...` and fail the native build on a missing
licence or attribution (FR-053). A fast verify check `licenses` (Windows, no build) runs the JS +
attribution part, so a bad JS dependency or an unattributed asset fails `verify:fast` too.

**Rationale**: no extra Gradle or CocoaPods plugin; CocoaPods already writes full licence texts;
POMs are what Gradle resolved, so the list is the real tree (US5 AC1).

**Alternatives**: `react-native-oss-licenses` / Google `oss-licenses-plugin` (Android only, Play
services UI); `license-checker` npm (unmaintained, JS only); a committed list (drifts, needs hand
edits; FR-050 forbids).

## §5 In-app review

**Decision**: core `review/trigger.ts`: a pure `ReviewTrigger` with an injected `Clock` and a
persistence port; events `sessionStarted`, `classifierChanged`, `otherInteraction`; returns
`{ request: boolean }`. Adapter `src/adapters/review/store-review.ts` wraps `expo-store-review`
(`isAvailableAsync` then `requestReview`, errors swallowed, 1 s delay). UI calls go through one
`ReviewInteractions` object in `AppServices`: the picker reports changes, every other control's
handler reports `otherInteraction`.

**Rationale**: FR-073; mirrors native `Review.kt` (count capped at 6, trigger time = max(start + 5
min, last request + 60 min, first launch + 60 min)).

## §6 Privacy notice and policy

**Decision**: notice sections in the core (A-18), rendered by `app/settings/privacy.tsx` (scroll view,
headings with `accessibilityRole="header"`), link "View online" via `Linking.openURL` (system
browser, US3 AC2). Pages workflow `.github/workflows/privacy-policy.yml`: on push to main touching the
notice or the page builder, build `artifacts/privacy-site/privacy/index.html` and deploy with
`actions/upload-pages-artifact` + `actions/deploy-pages` (A-16). Store answers in contracts/privacy.md.

## §7 Test seams and Maestro

**Decision**: existing fake camera, fake store (006) and `locale` argument; new fake review service
and clock (A-25); diagnostics fields (A-24). Seven flows (contracts/test-launch.md): `settings-appearance`,
`settings-numeric`, `settings-privacy`, `settings-detection`, `settings-licenses`, `settings-about`,
`settings-review`; `still-reclassify` gains the Settings step deferred by 004 A-16.


## Validation log

- 2026-12-20, CI stage (T117/T118), head 0afd899:
  - Run 50565567396 (ready_for_review): first attempt failed only in `android-16kb` (`live-age`
    first result 8.8 s against the 5 s CI bound on the second attempt; the main lanes passed
    `live-age` first time, the same flake as 004). Re-run of the failed jobs: `gate` PASS.
  - Run 50573378561 (workflow_dispatch, to get iOS share images): `gate` PASS; both Android
    shards and the 16 KB lane passed.
  - iOS, all three attempts: `build-ios` (with the licence build phase) and `permissions-ios`
    passed; then `simctl terminate` of the not-yet-running app timed out after 30 s, the launch
    after 60 s and every later install after 2 min (failure kind `infra`, a gate warning). The
    same pattern hit 006's runs; the simulator took about 4 minutes to boot. So the `settings-*`
    flows and `golden-share-ios` have not run on iOS, and T024's iOS references are not recorded.
  - Android share references were re-recorded for the point-based box stroke (A-6, A-33).

## Delegated reviews

- **2026-12-19, plan stage: English Settings, privacy notice, About and licence wording**
  (FR-014, FR-017, FR-040, FR-060; contracts/settings-ui.md § Strings and contracts/privacy.md §
  Notice text). Reviewed every new string. Checked:
  - native titles and options are kept verbatim where they exist ("Performance mode", "Fast and
    accurate", "Slow and even more accurate", "Analysis time", "Font size", the 11 colour names, the
    5 size names, "Premium Status"), with "Box colour"/"Box line width" using the spec's names in
    US English spelling ("Box color", "Box line width") like the rest of the app's English strings;
  - native summaries keep their tone ("the artificial intelligence's astonishingly accurate
    analysis") where they describe a setting, but never claim real accuracy next to the disclaimer;
  - refusal messages state the allowed range and nothing technical (FR-017);
  - the privacy notice makes only true claims for this build: nothing leaves the device except a
    user-initiated share, no ads/analytics/tracking, network only via the store, on-device storage
    listed exactly as FR-040, camera use only for on-device classification, photo picker without
    library permission; it avoids legal terms of art and does not promise anything about the
    stores' own processing beyond pointing to them;
  - About uses 003's existing `framing.entertainment` and `framing.ancestry` strings unchanged.
  Decision: approved as written. Legal sign-off of the policy is not claimed; the notice is factual
  product description, and the release checklist leaves any legal review to the maintainer.
- **2026-12-19, implement stage: Spanish Settings, privacy notice and About strings** (FR-014,
  FR-040; packages/core/src/i18n/es.ts). Reviewed every new es string against its en source. Checked:
  colour and size names match common Spanish UI usage ("Rojo", "Amarillo", "Muy grande"); the
  privacy notice keeps every factual claim of the en text and adds none; refusal messages keep the
  allowed ranges. Decision: approved as written.
- **2026-12-19, implement stage: production dependency privacy review** (FR-040 to FR-043;
  scripts/licenses/privacy-reviewed.json). Reviewed all 35 production dependencies for network use,
  storage, identifiers and tracking. Checked: no analytics, ads or tracking SDK; network only through
  the store billing library and user-initiated share; expo-store-review uses the platform review UI.
  Google ML Kit's bundled face detector sends usage and diagnostics metrics to Google (Google's ML
  Kit data disclosures). Decision (revised after review, A-41): all other dependencies approved;
  ML Kit **not approved**. Its datatransport uploads are disabled on Android; its Play services
  telemetry and its iOS telemetry cannot be disabled from the app, so the notice's "no analytics" and
  "only network use" claims, the "Data Not Collected" answers and the empty
  NSPrivacyCollectedDataTypes are not true as shipped. Resolving this (disclose and amend the
  constitution, or replace the detector) is a legal and product decision left to the maintainer and
  reported as a blocker; release is gated on it in docs/release-checklist.md § Privacy.
- **2026-12-19, implement stage: attribution wording** (FR-051, FR-052; assets/attributions.json).
  Checked the two Flaticon credits against the native `icon attributions.txt` ("Crown icons created
  by Freepik - Flaticon", "Face id icons created by inipagistudio - Flaticon") and the model credit
  against A-21. Decision: approved as written.
- **2026-12-20, CI stage: Android share references re-recorded** (T024; A-6, A-33, FR-010;
  `golden/references/share/android/*.png`). Recorded with `npm run golden:record-share -- --from`
  the `verify-android-2` golden-share artifact of CI run 50556538355 (head 9f5678f). Reviewed every
  image (still-fit, still-zoom-pan, live-front-mirrored, long-result, ancestry, rtl) against the
  previous reference with a per-pixel diff (threshold 24, as the check uses). Checked: same size
  (720x1280, long-result 480x1280); 1.11-1.48 % of pixels differ and every differing pixel lies on
  the inner or outer edge of the face box stroke (the line is now 5 pt x pixel ratio instead of 5 px);
  header, photo, result lines, framing text and shadow offset are unchanged; no EXIF/XMP (the
  recorder refuses it). Decision: approved, approvedBy "claude (delegated by tombarreras)". The iOS
  references are unchanged in this commit: the CI `ios` lane was skipped for this pull request, so
  there is no iOS golden-share artifact to record from; they are re-recorded from the first iOS
  device run (still part of T024).
- **2026-12-22, CI stage: iOS share references re-recorded** (T024, iOS half; A-6, A-33, FR-010; `golden/references/share/ios/*.png`).
  Recorded with `npm run golden:record-share -- --from` the `verify-ios` golden-share artifact of
  CI run 51139051938 (head df43d8b, the first iOS run to reach `golden-share-ios`, after 010 A-49).
  Reviewed every image (still-fit, still-zoom-pan, live-front-mirrored, long-result, ancestry, rtl)
  side by side with the previous reference and with a per-pixel diff (threshold 24, as the check
  uses). Checked: same size (720x1280, long-result 480x1280); 0.73-0.98 % of pixels differ, all on
  the face box stroke, which is now drawn in points (thicker); header, photo, result lines, framing
  text and shadow are unchanged; no EXIF/XMP (the recorder refuses it). The `rtl` image keeps 008's
  right-to-left layout, and its Arabic title "توقع العمر مقدم من FaceBreak" has ordinary spacing
  before the Latin name (005 A-39). Decision: approved, approvedBy "claude (delegated by tombarreras)".
