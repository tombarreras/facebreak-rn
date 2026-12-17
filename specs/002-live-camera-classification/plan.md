# Implementation Plan: Live Camera Classification

**Branch**: `002-live-camera-classification` | **Date**: 2026-12-17 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-live-camera-classification/spec.md`

## Summary

Replace 001's placeholder main screen with FaceBreak's live camera screen, proven end to end with the
Age classifier: camera permission flow with an explanation, front/back/no-camera handling, ML Kit face
detection on every frame, largest-face selection, the shoulder-width crop drawn as a rounded box,
100 ms classification throttling, sliding-window averaging, the native Age display rule, an accessible
and rate-limited result, the classifier picker contract, portrait and landscape, and 16 KB-page
Android support.

Technical approach ([research.md](research.md)):
- All per-frame logic is one pure TypeScript class in the core, `LivePipeline`, with injected
  `detectFaces` and `classify` ports, plus a pure screen-state reducer. The same pipeline processes
  fake and camera frames (Principles II, III).
- Camera frames come from VisionCamera 5's frame output (RGB, upright, 480 px, up to 30 fps, research A-41) through
  the existing `CameraFrameSource`; fake frames come from 001's `FakeFrameSource`.
- Faces are found by a small local Expo module that runs ML Kit on the RGBA frame, so box, crop and
  golden preprocessing share one coordinate space and one code path.
- Inference reuses 001's `react-native-fast-tflite` runner and the core `cropFace` /
  `buildInputTensor`, exactly as the golden runner does.
- The catalogue, entitlements, premium entry point, settings and messages are interfaces in the core
  with minimal 002 implementations that 003, 006, 007 and 008 replace.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 for tooling; Kotlin and Swift only in
the local `modules/face-detector` Expo module.

**Primary Dependencies**: existing: Expo SDK 58 (`expo` 58.0.26), React Native 0.88.1, React 19.3.0,
`react-native-fast-tflite` 3.0.1, `@react-native-ml-kit/face-detection` 2.0.1 (its ML Kit binaries
are reused), `react-native-launch-arguments` 4.1.1, `react-native-safe-area-context` 5.11.1,
`expo-router` 58.0.32. Changed: `react-native-vision-camera` 5.2.4 → **5.2.5**. New (pinned):
`react-native-vision-camera-worklets` **5.2.5**, `react-native-worklets` **0.14.0** (already in the
lockfile through reanimated; made direct), `@expo/vector-icons` **15.1.1**. Rationale in research §3
and §8.

**Storage**: none. Lens, permission "asked" flag, settings and selection are in memory (lens: FR-010;
selection persistence: 003; settings: 007). No frames, crops or results are stored (FR-021).

**Testing**: Jest 30.5.2 (core project in Node; app project with `jest-expo`), Maestro 2.12.1 flows on
the fake source, existing golden tests (unchanged references), release guard, 16 KB check.

**Target Platform**: Android (Expo 58 minimum SDK; CI emulator API 35 plus the 16 KB-page image) and
iOS (Expo 58 minimum; CI simulator x86_64 under Rosetta because of ML Kit, 001 A-13). Phones; tablets
use the phone layout. iOS and Android device work runs in CI (Windows dev machine).

**Project Type**: mobile app (Expo, CNG) with the `@facebreak/core` workspace package.

**Performance Goals**: first result ≤ 1 s on the reference device (≤ 5 s on CI); ≥ 8 results/s and
≥ 10 box updates/s; preview ≥ 24 fps, no stall > 100 ms; rotation recovery ≤ 1 s; permission grant to
preview ≤ 2 s (SC-001 to SC-004, SC-007).

**Constraints**: offline and no frame leaves the device (FR-021, constitution Privacy); one frame in
flight, no queue (FR-015); classify at most every 100 ms (FR-016); no test-only control in production
(FR-040); every Android native library 16 KB-aligned (FR-037); CI job time budgets (001/009).

**Scale/Scope**: one screen, one classifier (Age, 101 labels), 4 core modules (`live/`,
`classifiers/`, `i18n/`, plus the `selectFace` change), 1 native module, 3 Maestro flow files, 4 new
test-only surfaces.

No NEEDS CLARIFICATION remains: every open point is settled in [research.md](research.md)
(A-1 to A-25).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, plan and tasks before production code; behaviour changes update the spec first | `spec.md` is clarified (Session 2026-12-17) and its checklist passes. This plan adds no behaviour beyond the spec; interpretations (permission mapping, text sizes, hidden Gallery until 004, composite fixtures, fake permission prompt) are assumptions A-6 to A-24, not new requirements. The one cross-feature code change, the golden runner switching to `selectFace`, is required by FR-041 | PASS |
| **II. Pure TypeScript Core** | Logic in the core; no RN/Expo/native imports; Jest in Node; thin adapters; every core module tested | Face selection, crop, throttling, frame dropping, averaging, resets, Age display rule, error state, announcement policy, screen/permission/lens state, bottom-bar rules, coordinate mapping, catalogue, entitlement and settings contracts and English messages all live in `packages/core/src/{live,classifiers,i18n}/`, each with `*.test.ts`. Adapters (VisionCamera, permission and `Linking`, the ML Kit module, TFLite, `AppState`, `AccessibilityInfo`) only move data. Enforced by the existing `core-boundary` check | PASS |
| **III. Injectable Camera Pipeline** | Injected frames through the same interface as the camera; camera features testable without a camera | Camera and fake frames both enter as `Frame`s through `FrameSource` and the same `LivePipeline`; detection runs on the `Frame`, not on a camera-only buffer. Permission state, camera set and lens label are injectable in test builds (FR-040), so every branch runs on emulators, simulators and CI | PASS |
| **IV. Golden-Output Model Tests** | Shipped models have golden tests; they pass before runtime/preprocessing changes merge; intentional output changes called out | No model, runtime, preprocessing or postprocessing change: live inference reuses `cropFace`, `buildInputTensor` and the 001 TFLite runner. The golden runner's face choice moves to `selectFace` (FR-041); every pipeline fixture has one face, so no reference changes, and golden runs on both platforms in the gate. Age model-level golden tests remain 003's | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow for its primary scenario; fake camera only; passes on iOS and Android | `live-age.yaml`, `live-permission.yaml`, `live-controls.yaml` cover the primary scenario of every user story (US1 to US6) on the fake source, on both platforms in CI; `live-age` also runs on the 16 KB emulator lane. No flow uses a live camera | PASS |
| **VI. No Secrets in the Repository** | No keys, keystores, profiles, credentials, `.env*` | No new secret. Device runs reuse the existing `FACEBREAK_ASSETS_TOKEN` CI secret. No signing material (debug-signed test builds). Model files and fixture images stay gitignored; no new private fixture is needed (A-16) | PASS |
| Tech constraints | Expo + TS strict; platform code behind shared interfaces; on-device TFLite; no network for classification; Jest + Maestro; entertainment framing | The face-detector module and camera adapter sit behind core ports. Inference and detection run on device; the pipeline makes no network call (SC-009, tested). Results are "apparent" (FR-026). No analytics, ads or tracking SDK is added | PASS |
| Privacy | Frames and results never leave the device; no data collection | Frames are held in memory only for the frame in flight; nothing is written, logged or sent (FR-021). Metrics are counts and timings only | PASS |
| Release & migration | App ID, versionCode > 54 | Unchanged. Orientation becomes `default` (A-21); the camera permission was already declared | PASS |
| Workflow & gates | Constitution Check; merge gates typecheck, lint, Jest, golden, Maestro | This section; all gates run in `npm run verify` and CI unchanged, with the new flows and surfaces added | PASS |

**Result**: no violations. Complexity Tracking is empty.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- the core contracts (`live-pipeline.md`, `catalogue.md`) use only plain types and Promises; adapters
  are listed separately in `face-detector-module.md` and `live-screen.md` (II);
- test-only controls are registered surfaces with production stubs (`test-launch.md`), so the release
  guard proves their absence (III, FR-040);
- the native module adds no `.so` and stores nothing (VI, FR-021, FR-037);
- every user story maps to a flow step in `test-launch.md` and a row in `quickstart.md` (V).

Still PASS. Known risks, tracked and not exceptions:
- **JS-thread load** (research §1, §3): crop and tensor building run on the JS thread at ≤ 10/s. If
  the reference-device check (A-17) misses SC-002, the fallback is to move the crop and tensor into the
  frame-output worklet behind the same ports; the core contract does not change.
- **Reference-device criteria** (SC-001 to SC-003, the 2 s part of SC-004, SC-007) are measured manually after merge (A-17)
  and reported as not measured until then, never as passed.

## Project Structure

### Documentation (this feature)

```text
specs/002-live-camera-classification/
├── spec.md
├── plan.md              # this file
├── research.md          # decisions, assumptions A-1..A-25, delegated reviews
├── data-model.md        # entities, state, derived rules
├── quickstart.md        # validation scenarios
├── contracts/
│   ├── live-pipeline.md        # core LivePipeline, selection, averaging, Age rule, announcements
│   ├── catalogue.md            # catalogue, entitlements, premium entry, settings, messages (003/006/007/008 seams)
│   ├── face-detector-module.md # local Expo ML Kit module
│   ├── live-screen.md          # layout, testIDs, strings, accessibility, lifecycle
│   └── test-launch.md          # launch arguments, release-guard surfaces, Maestro flows
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

New (+) and changed (~) paths; everything else is as 001/009 left it.

```text
app.config.ts                       ~ orientation 'default'; NSCameraUsageDescription wording;
                                      vision-camera config plugin if required by 5.2.5
package.json                        ~ deps: vision-camera 5.2.5, vision-camera-worklets 5.2.5,
                                      react-native-worklets 0.14.0, @expo/vector-icons 15.1.1
jest.config.ts, tsconfig.json,      ~ include modules/face-detector (app project, lint, typecheck)
eslint.config.mjs
app/index.tsx                       ~ renders LiveScreen (golden mode unchanged)

modules/face-detector/              + local Expo module (contracts/face-detector-module.md)
├── expo-module.config.json
├── index.ts                        + detectFaces(rgba, width, height, options)
├── __mocks__/index.ts              + Jest mock
├── android/…/FaceDetectorModule.kt + ML Kit on Bitmap
└── ios/FaceDetectorModule.swift    + ML Kit on UIImage (+ podspec depending on GoogleMLKit/FaceDetection)

packages/core/src/
├── live/                           + pipeline.ts, select-face.ts, averaging.ts, announcements.ts,
│                                     screen-state.ts (reducer, modes, bottom/top bar), permission.ts,
│                                     lens.ts, reset.ts (ResetReason type), mapping.ts (frameRectToView, resultFontSize),
│                                     settings.ts, metrics.ts, index.ts  (+ *.test.ts each)
├── classifiers/                    + definition.ts, age.ts (display rule), catalogue.ts,
│                                     entitlements.ts, picker.ts, index.ts  (+ *.test.ts each)
├── i18n/                           + messages.ts (keys, Messages type), en.ts  (+ test)
├── golden/census.ts                ~ largestFace delegates to selectFace's area rule (FR-041)
└── index.ts                        ~ export live, classifiers, i18n

src/
├── adapters/
│   ├── camera/camera-frame-source.ts   ~ 30 fps cap (A-41), 480 px, start() no longer prompts
│   ├── camera/live-camera-view.tsx     + VisionCamera preview + frame output worklet → pushFrame
│   ├── camera/permissions.ts           + status/request/openSettings adapter
│   ├── camera/camera-devices.ts        + CameraSet from the device factory
│   ├── face-detection/live-detector.ts + Frame → modules/face-detector
│   ├── launch-args.ts                  ~ cameraPermission, permissionAnswer, cameras, catalogue,
│   │                                     fixture lists
│   └── frame-source-factory.ts         ~ fixture lists; lens-aware camera source
├── config/built-features.ts            + compiled-in entry points (empty set in 002)
├── testing/                            + fake-camera-environment.ts, fake-preview.tsx,
│                                         test-catalogue.ts, test-diagnostics.tsx
│                                       ~ fake-frame-source.ts (fixture lists, preview asset per frame),
│                                         golden-runner.ts (selectFace)
├── testing-stub/                       + stubs for the four new modules
└── ui/live/                            + LiveScreen.tsx, use-live-session.ts (source + pipeline +
                                          reducer wiring), FaceBoxOverlay.tsx, ResultText.tsx,
                                          BottomBar.tsx, ClassifierPicker.tsx, PermissionScreens.tsx,
                                          MessageScreen.tsx, use-announcements.ts  (+ *.test.tsx)
                                        ~ MainScreen.tsx / use-frame-source.ts removed or folded into
                                          LiveScreen (testIDs kept, research A-20)

e2e/flows/                          + live-age.yaml (tag 16kb), live-permission.yaml, live-controls.yaml
scripts/verify/release-guard/surfaces.json  ~ four new entries
```

**Structure Decision**: keep 001's single Expo app plus `packages/core`. New logic goes into three new
core folders (`live/`, `classifiers/`, `i18n/`); the UI goes into `src/ui/live/`; native code goes into
one local Expo module under `modules/` (Expo's standard location for local modules, autolinked by
prebuild, so `android/` and `ios/` stay generated and gitignored). Test-only code stays in
`src/testing/` with production stubs, as 001 A-34 requires.

## Implementation notes for tasks

Order that keeps the gate green at each step:
1. Core: lens/camera-set rules and the screen reducer's `cameras-detected` (needed by US1, A-25),
   `selectFace` (and golden runner switch), `AveragingWindow`, Age display rule, messages,
   `LivePipeline`, announcement gate, mapping, screen reducer, bottom bar, catalogue/entitlements/
   settings contracts, with tests.
2. Dependencies and `modules/face-detector` (Android first; iOS in CI), Jest mock, typecheck/lint
   includes.
3. Adapters: permissions, camera devices, camera view with frame output, `CameraFrameSource` changes,
   live detector, launch arguments, fixture lists.
4. Test-only surfaces with stubs and registry entries; release guard green.
5. UI: `LiveScreen` and components; app Jest tests; 001 flows still green.
6. Maestro flows; `live-age` on the 16 KB lane; full CI on both platforms.
7. Manual reference-device check (A-17), recorded in research.md after merge.

Maintainer touchpoints (not blockers): the post-merge reference-device measurement (A-17).

## Complexity Tracking

No constitution violations, so nothing to justify.
