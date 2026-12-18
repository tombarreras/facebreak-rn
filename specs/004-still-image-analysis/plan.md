# Implementation Plan: Still-Image Analysis

**Branch**: `004-still-image-analysis` | **Date**: 2026-12-18 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/004-still-image-analysis/spec.md`

## Summary

Add FaceBreak's still screen: pick a photo with the system photo picker or take one with the system
capture UI (never saved to the library), show it upright and fit-centred, classify it with the same
detection, face choice, crop, models and display rules as the live screen (one run, no averaging),
pinch-zoom 0.1x–10x and pan with re-classification of exactly the visible region (dark grey #444444
outside the image) when the fingers lift, re-classify on classifier change, rotation and return from
Settings, and keep the image, viewport and result in memory while the user is away.

Technical approach ([research.md](research.md)):
- One `ImageSource` port in the core; production uses `expo-image-picker` (Photo Picker / PHPicker,
  capture UI to the app cache) with photo-library permissions switched off; tests use a scripted
  source driven by launch arguments that copies bundled fixtures (§1, §11).
- A new local Expo module, `modules/still-image`, decodes once with EXIF orientation, downscales to a
  4096-px working copy composited on #444444, keeps it decoded, and renders any viewport plan to an
  RGBA `Frame` (§2, §3).
- The core plans everything: viewport maths, render plans, the still session reducer with effects and
  sequence numbers, the bottom bar, and `classifyStill`, which shares a new `runClassifier` with
  `LivePipeline` (§4, §6, §9).
- Gestures run on the UI thread with Gesture Handler + Reanimated; the JS side hears only "gesture
  started" and "gesture ended with this viewport" (§5).
- The selection controller and model cache become app-wide so both screens share them (§8).

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 for tooling; Kotlin and Swift in the
new `modules/still-image` local Expo module.

**Primary Dependencies**: existing: Expo SDK 58 (`expo` 58.0.26), React Native 0.88.1, React 19.3.0,
`expo-router` 58.0.32, `expo-file-system` 58.0.14, `react-native-fast-tflite` 3.0.1,
`react-native-worklets` 0.14.0, `@expo/vector-icons` 15.1.1, 002's `modules/face-detector`. New
(pinned): `expo-image-picker` **58.0.10**, `react-native-gesture-handler` **3.5.1**,
`react-native-reanimated` **4.8.1** (research §1, §5). No other change.

**Storage**: in memory: the still session (image reference, viewport, classifier, outcome). On disk,
app-private cache only: one working copy `cache/still/<token>.jpg`, plus the picker's transient copy in
`cache/ImagePicker/` until prepared; both swept at cold start (FR-022). Nothing in the photo library,
nothing sent anywhere.

**Testing**: Jest 30.5.2 (core in Node; app project with `jest-expo` and the module mocks; tests
project for repo and golden checks), Maestro 2.12.1 flows against the scripted source on Android and
iOS in CI, the release guard, the 16 KB check, a new `permissions` check, existing goldens unchanged.

**Target Platform**: Android (minSdk 26; CI emulator API 35 and the 16 KB lane) and iOS (Expo 58
minimum; CI simulator). All device work runs in CI (Windows dev machine).

**Project Type**: mobile app (Expo, CNG) with the `@facebreak/core` workspace package.

**Performance Goals**: SC-001 image ≤ 1 s / result ≤ 2 s at 12 MP (≤ 2 s / ≤ 3 s at 50 MP); SC-002
result ≤ 1 s after a gesture; SC-003 ≥ 55 fps while pinching/panning at 50 MP; SC-004 no OOM over
20 × 50 MP, memory back within 10 %. Reference devices: Samsung Galaxy A54 and the oldest iPhone the
Expo 58 minimum supports; measured manually after merge (research §13). CI bounds: first result
< 5 s, re-classification < 3 s, five 50 MP loads without a crash.

**Constraints**: no photo-library permission and no library writes (FR-002, FR-003, SC-006);
offline, on-device only (FR-021, FR-023); one decoded working image ≤ 4096 px (~64 MB) and one frame
≤ 2048 px (~16 MB) at a time; only the latest request's result is shown or announced (FR-017,
FR-026); release builds contain no scripting hook (FR-020); every Android native library 16 KB-aligned;
per-flow Maestro budget 3 min Android / 6 min iOS.

**Scale/Scope**: one new screen and route, 6 core modules (`still/viewport`, `state`, `classify`,
`image-source`, `bottom-bar`, `working-copy`) plus the shared `classifiers/run`, one native module
(4 functions), 9 strings, 2 test-only surfaces, 6 Maestro flows, 1 new verify check.

No NEEDS CLARIFICATION remains: every open point is settled in [research.md](research.md) (§1 to §13,
assumptions 1–5 and A-6 to A-25).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, plan and tasks before production code; behaviour changes update the spec first | `spec.md` is clarified (Session 2026-12-18, assumptions 1–5) and its checklist passes. The plan adds no behaviour beyond the spec; interpretations (Take Picture permission overlay, loading Cancel, open-failed panel, Settings-only re-classify on return, Share and Settings steps deferred to 005/007) are assumptions A-6 to A-25, each tied to a requirement | PASS |
| **II. Pure TypeScript Core** | Logic in the core; no RN/Expo/native imports; Jest in Node; thin adapters; every core module tested | Viewport maths, pinch damping, render plans, the still session reducer (when to classify, stale results, what to delete, when to exit), bottom-bar rules, `classifyStill`, `runClassifier`, image-script parsing and working-copy rules live in `packages/core/src/{still,classifiers}/`, each with `*.test.ts`. The native module, picker adapter, gesture worklet and screen only move data; the worklet's copy of `pinchStep` is checked against the core's by a test. The `core-boundary` check enforces imports | PASS |
| **III. Injectable Camera Pipeline** | Injected frames through the same interface as the camera; camera features testable without a camera | Every still image enters through one `ImageSource` (picker, capture UI, fixtures alike, FR-020) and every classified viewport is a `Frame` through the same detection → selection → crop → model path as live. The scripted source and viewport presets make every story runnable on emulators, simulators and CI with no camera or library | PASS |
| **IV. Golden-Output Model Tests** | Shipped models have golden tests; they pass before runtime/preprocessing changes merge; intentional output changes called out | No model, runtime, preprocessing or display-rule change. `runClassifier` is a move of `LivePipeline`'s model stage with no behaviour change; model, pipeline and display goldens stay unchanged and gate on both platforms, and `classifyStill` is tested for parity with a one-frame live run. The new still-orientation device step adds coverage, not a tolerance | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow for its primary scenario; fake camera only; passes on iOS and Android | Six flows cover the primary scenario of every story (US1–US5) plus the 50 MP case, all against the scripted image source and the fake frame source, on Android and iOS in CI. Known limits, not exceptions: US1's "Share visible" step is added by 005 and US4's Settings step by 007, whose features own those entries (A-16, A-17) | PASS |
| **VI. No Secrets in the Repository** | No keys, keystores, profiles, credentials, `.env*` | No new secret; CI reuses `FACEBREAK_ASSETS_TOKEN` for private fixtures. Fixture images and models stay gitignored; working copies live only in the device cache | PASS |
| Tech constraints | Expo + TS strict; platform code behind shared interfaces; on-device TFLite; no network; Jest + Maestro; entertainment framing | The picker and the image module sit behind core ports; inference and detection run on device; results carry 003's framing lines | PASS |
| Privacy | Photos and results never leave the device except an explicit share; no data collection | Photos stay in app-private cache, are deleted on replace, on Live and at cold start; no library write, no network code; checked by the `permissions` check and a privacy repo test | PASS (with the spec-approved difference below) |
| Release & migration | App ID, versionCode, feature parity | Unchanged IDs. Parity: every native still-screen behaviour (inventory §3) is ported; the differences are the spec's approved ones (1–6) | PASS |
| Workflow & gates | Constitution Check; typecheck, lint, Jest, golden, Maestro gates | This section; all gates run in `npm run verify` and the CI `gate`, with the new flows, surfaces and check added | PASS |
| Delegated reviews | Maintainer review steps done by the agent and recorded | English copy reviewed and recorded in research.md; e2e fixture confirmation is listed as an implement-stage review | PASS |

**Justified exception (feature parity)**: native saves every Take Picture shot to the user's gallery;
the rewrite does not (spec "Intentional differences" 1, accepted by the maintainer on 2026-11-25 as a
privacy improvement). It removes a capability nobody asked for, needs no permission, and matches the
constitution's privacy rule. Recorded in Complexity Tracking.

**Result**: no unjustified violations.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- `still-core.md` and `image-source.md` (core part) use plain TypeScript types and Promises only; the
  picker adapter, native module and screen are listed separately as adapters (II);
- both test-only controls are registered release-guard surfaces with stubs, and the scripted source
  goes through the real `prepareImage` path, so flows test the shipped decoding (III, FR-020);
- `runClassifier` is a move with existing tests unchanged; no golden reference changes (IV);
- every user story maps to a flow in `test-launch.md` and a row in `quickstart.md` (V);
- no new secret or committed image (VI).

Still PASS. Known risks, tracked and not exceptions:
- **`expo-image-picker` permissions on Android**: if its manifest or plugin adds a storage or media
  permission in this version, `android.blockedPermissions` strips it and the `permissions` check fails
  the build if any remains.
- **Expo module byte transfer** (`Uint8Array` results from Kotlin/Swift): 002 hit a Hermes threading
  crash with `Uint8Array` arguments; results are returned as `ByteArray` / `Data`, which Expo copies on
  the JS thread. Verified in the first CI device run; any fix stays inside the module and its
  TypeScript wrapper, so the core contract does not change. Frames are never written to disk as a
  workaround (FR-021).
- **iOS ML Kit simulator is x86_64 under Rosetta** (002): still flows add simulator time; flows are
  split as above to stay within 6 minutes each.
- **Reference-device criteria** (SC-001–SC-004 device figures) are "not measured" until recorded.

## Project Structure

### Documentation (this feature)

```text
specs/004-still-image-analysis/
├── spec.md
├── plan.md              # this file
├── research.md          # decisions §1-§13, assumptions 1-5 and A-6..A-25, delegated reviews
├── data-model.md        # image source, viewport, render plan, request/outcome, reducer, bar, files
├── quickstart.md        # validation guide
├── contracts/
│   ├── image-source.md        # core port, expo-image-picker adapter, scripted test source
│   ├── still-image-module.md  # local Expo module: prepare, open, render, close
│   ├── still-core.md          # viewport, plans, runClassifier, classifyStill, reducer, bar
│   ├── still-screen.md        # route, layout, gestures, lifecycle, strings, testIDs
│   └── test-launch.md         # launch arguments, surfaces, checks, Maestro flows
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

New (+) and changed (~) paths; everything else is as 001, 002, 003, 009 and 010 left it.

```text
package.json                         ~ deps: expo-image-picker 58.0.10, react-native-gesture-handler 3.5.1,
                                       react-native-reanimated 4.8.1
app.config.ts                        ~ expo-image-picker plugin (no photo/mic permission), blockedPermissions
app/_layout.tsx                      ~ GestureHandlerRootView; cold-start sweep of cache/still, cache/ImagePicker
app/index.tsx                        ~ live screen gets AppServices; Gallery/Take Picture push /still
app/still.tsx                        + still route

modules/still-image/                 + local Expo module (contracts/still-image-module.md)
├── expo-module.config.json, index.ts, __mocks__/index.ts, index.test.ts
├── android/…/StillImageModule.kt    + BitmapFactory + ExifInterface + Canvas render
└── ios/StillImageModule.swift       + ImageIO thumbnail-with-transform + CGContext render (+ podspec)

packages/core/src/
├── still/                           + viewport.ts, state.ts, classify.ts, image-source.ts, bottom-bar.ts,
│                                      working-copy.ts, metrics.ts, reference-render.ts, index.ts (+ tests)
├── classifiers/run.ts               + runClassifier (moved from LivePipeline) (+ test)
├── live/pipeline.ts                 ~ uses runClassifier (no behaviour change)
├── live/screen-state.ts             ~ BottomBarEntryId gains 'live'
├── i18n/messages.ts, en.ts          ~ still.*, common.ok, bar.* keys
└── index.ts                         ~ export still

src/
├── adapters/still/                  + picker-image-source.ts, still-files.ts (cache paths, delete, sweep),
│                                      still-renderer.ts (plan → module → Frame)  (+ tests)
├── adapters/launch-args.ts          ~ stillLibrary, stillCapture, stillViewports
├── config/built-features.ts         ~ gallery, take-picture
├── testing/                         + scripted-image-source.ts, still-test-controls.tsx (+ tests)
├── testing-stub/                    + stubs for both
├── ui/app-services.ts               + shared SelectionController, model cache, detector factory
├── ui/live/                         ~ use-live-session.ts (AppServices), BottomBar.tsx ('live', labels),
│                                      LiveScreen.tsx (gallery/take-picture actions)
└── ui/still/                        + StillScreen.tsx, StillImageView.tsx (gestures), use-still-session.ts,
                                       still-store.ts, pinch-worklet.ts  (+ *.test.tsx)

scripts/fixtures/generate-map.ts     ~ map synthetic `stills` entries (+ test)
scripts/golden/e2e-lines.ts          ~ still mode (full-image frame) for computed flow lines
scripts/verify/checks/permissions.ts + SC-006 check (+ test); registered in checks/index.ts
scripts/verify/release-guard/surfaces.json  ~ scripted-image-source, still-test-controls
tests/repo/still-privacy.test.ts     + FR-003/FR-021 source scan
tests/golden/still-orientation.test.ts + SC-005 host side
e2e/flows/                           + still-gallery, still-capture, still-zoom, still-reclassify,
                                       still-survival, still-large
```

**Structure Decision**: keep the single Expo app plus `packages/core`. Still logic gets its own core
folder (`still/`) next to `live/`; the shared model stage moves to `classifiers/run.ts` because both
screens call it. Native code goes into a second local module under `modules/`, like 002's detector.
The UI gets `src/ui/still/` and a small `src/ui/app-services.ts` for what both screens share.
Test-only code follows the `src/testing/` + stub pattern.

## Implementation notes for tasks

Order that keeps the gate green at each step:
1. Core: `viewport` (+ reference renderer), `runClassifier` extraction with `LivePipeline` switched over
   (existing tests green), `classifyStill`, `image-source` script parsing, `bottom-bar` + `'live'` ID,
   `working-copy`, messages, then the `stillReducer` with its invariant tests.
2. Dependencies (`expo-image-picker`, Gesture Handler, Reanimated) and app config (plugin, blocked
   permissions) with `app-config.test.ts`; `GestureHandlerRootView`.
3. `modules/still-image` (Android first, iOS in CI), Jest mock, typecheck/lint includes.
4. Adapters: picker source, still files (sweep), renderer; `AppServices` lift with live tests green.
5. Test-only surfaces with stubs and registry entries; launch arguments; `fixtures:map` stills.
6. UI: `StillScreen`, gestures, live-screen wiring, `BUILT_FEATURES`; app Jest tests.
7. Verify: `permissions` check, privacy repo test, still-orientation test and device step, `e2e-lines`
   still mode.
8. Maestro flows; full CI on both platforms; record e2e fixture review in research.md.
9. Manual reference-device check (research §13), recorded after merge.

Maintainer touchpoints (not blockers): the post-merge reference-device measurement (no cost, no
credentials).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Feature-parity difference: Take Picture does not save to the user's gallery (spec difference 1) | Privacy rule: photos must not leave the app or linger outside it; the maintainer accepted it on 2026-11-25 | Keeping native's gallery write needs library write permission and leaves face photos behind, against the constitution's privacy constraint |
| Three new dependencies (`expo-image-picker`, Gesture Handler, Reanimated) | System picker/capture UIs without permissions (FR-002, FR-003); UI-thread gestures for SC-003 | Hand-written picker in the native module (more native code, two platforms); JS `PanResponder` (every move crosses to JS, risks SC-003) |
| A second local native module | Orientation, bounded decoding and viewport rendering identical on both platforms (FR-006, SC-001, SC-004) | `react-native-nitro-image` (no orientation or downsampling on Android, inconsistent `renderInto`); `expo-image-manipulator` (full-size decode at 50 MP) |
