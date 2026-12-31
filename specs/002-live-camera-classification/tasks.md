---

description: "Task list for feature 002-live-camera-classification"
---

# Tasks: Live Camera Classification

**Input**: Design documents from `specs/002-live-camera-classification/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (Principles II-V) requires a Jest test for every core module,
golden tests for shipped models and pipeline changes, and Maestro flows on the fake camera for every
user-facing flow. Every task that changes behaviour is paired with the test that proves it: core
logic with a `packages/core/src/**/*.test.ts` Jest test, app adapters and UI with a `src/**/*.test.ts(x)`
Jest test (`jest-expo`), the golden runner change with the existing golden lanes, and each user story's
primary scenario with a Maestro flow step ([contracts/test-launch.md](contracts/test-launch.md)).
Within each story, test tasks come first and MUST fail before the implementation task they cover is
done. Tasks that only add configuration data with no behaviour have no test of their own.

**Organization**: tasks are grouped by user story in spec priority order: US1 (P1), US2 (P1),
US3 (P2), US4 (P2), US5 (P2), US6 (P3). Maestro flow files are shared between stories (research
A-18): `live-age.yaml` is created in US1 and extended by US5 and US6; `live-permission.yaml` is created
in US2 and extended by US4; `live-controls.yaml` is created in US3 and extended by US4.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story the task belongs to (US1-US6)
- Every task names its exact file paths

## Path conventions

Paths follow [plan.md, Project Structure](plan.md#project-structure):
- pure core in `packages/core/src/` (new folders `live/`, `classifiers/`, `i18n/`), Jest project `core`
- Expo app in `app/` and `src/` (adapters, `src/ui/live/`, test-only code in `src/testing/` with
  production stubs in `src/testing-stub/`), Jest project `app`
- local Expo module in `modules/face-detector/`
- Maestro flows in `e2e/flows/`; repository tests in `tests/repo/`

Data-model citations use the form "data-model.md `Entity.field`".

---

## Phase 1: Setup (shared infrastructure)

**Purpose**: dependencies, project includes and the empty core folders, so every later task compiles.

- [X] T001 Update `package.json`: `react-native-vision-camera` 5.2.4 → `5.2.5`; add exact pins `react-native-vision-camera-worklets` `5.2.5`, `react-native-worklets` `0.14.0` and `@expo/vector-icons` `15.1.1` (research §3, §8; no `^`/`~`). Run `npm install` to update `package-lock.json` and `npx expo install --check` to confirm the Expo-compatible versions; confirm `npm ls react-native-worklets` shows one copy.
- [X] T002 [P] Create empty barrels `packages/core/src/live/index.ts`, `packages/core/src/classifiers/index.ts`, `packages/core/src/i18n/index.ts` and export them from `packages/core/src/index.ts`.
- [X] T003 [P] Include `modules/face-detector` in `tsconfig.json` (app project), `eslint.config.mjs` (type-checked TS rules) and the `app` project of `jest.config.ts` (roots, plus a `moduleNameMapper` entry matching only imports that end in `modules/face-detector` (for example `'(.*)/modules/face-detector$'`) so app code that imports the module gets its `__mocks__/index.ts` in Jest, while the wrapper's own test imports `./index` directly and is not redirected; see T009), per plan.md Project Structure.
- [X] T004 Check that `npx tsc -b`, `npx eslint . --max-warnings 0` and `npx jest` still pass after T001-T003 (no behaviour change yet), with `package.json`, `tsconfig.json`, `eslint.config.mjs` and `jest.config.ts` as changed.

**Checkpoint**: dependencies pinned, new folders compile, the gate is still green.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the core types and seams every story uses (messages, settings, classifier definition,
reset reasons, lens and camera set), the face-detector native module, and the screen-state skeleton.

**CRITICAL**: no user story work starts until this phase is complete.

### Tests (write first, see them fail)

- [X] T005 [P] Write `packages/core/src/i18n/messages.test.ts`: `EN_MESSAGES` has every key and the exact English text in [contracts/live-screen.md](contracts/live-screen.md) § Strings; `createMessages(EN_MESSAGES)` returns a `Messages` function that returns the text for each key; no value is empty.
- [X] T006 [P] Write `packages/core/src/live/settings.test.ts`: `DEFAULT_LIVE_SETTINGS` equals the native defaults in data-model.md `LiveSettings` (all six fields); `CONSTANT_SETTINGS.get()` returns them and `subscribe` returns a working unsubscribe that is never called back.
- [X] T007 [P] Write `packages/core/src/classifiers/definition.test.ts`: `CATALOGUE_002` has exactly one entry with `id` `'age'`, `DEFAULT_CLASSIFIER_ID === 'age'`, the Age entry's `models` is `[{ model: 'AgeModel5', cropMode: 'shoulders' }]`, `primaryCropMode` is `'shoulders'`, `nameKey` is `'classifier.age'` and `topLabels` is undefined (data-model.md `ClassifierDefinition`).
- [X] T008 [P] Write `packages/core/src/live/screen-state.test.ts` (skeleton cases; later stories add theirs): initial state per data-model.md `LiveScreenState` (`permission: 'not-asked'`, `cameras: 'unknown'`, `lens: null`, `explanationAcknowledged: false`, `requesting: false`, `foreground: true`, `focused: true`, `sourceError: null`, `analysisError: false`, `classifierId: DEFAULT_CLASSIFIER_ID`; research A-25); `cameras-detected` sets `cameras` and sets `lens` to `defaultLens(cameras)` (FR-007), so the screen leaves `checking`; `screenMode` returns `checking` while `cameras === 'unknown'`, `paused` when not `foreground` or not `focused`, `camera-unavailable` with a `sourceError`, `analysis-unavailable` with `analysisError`, else `live`; `shouldRunCamera` is true only in `live` and `analysis-unavailable`; `app-background`/`app-foreground`, `blur`/`focus`, `source-error`, `analysis-error`, `analysis-recovered` and `retry-tapped` transitions.
- [X] T009 [P] Write `modules/face-detector/index.test.ts` (app project; imports `./index` directly and mocks `requireNativeModule` from `expo-modules-core`, so the real wrapper is tested, not the T003 mock) and `src/adapters/face-detection/live-detector.test.ts` (uses the T003 mock): the JS wrapper forwards `rgba`, `width`, `height` and options to the native module and maps `FaceBox` to core `Rect`; the adapter binds a `Frame` to `detectFaces(frame.data, frame.width, frame.height, { performanceMode, minFaceSize: 0.1 })`; a native rejection with `ERR_FACE_DETECTION` rejects the port (no user-visible message) ([contracts/face-detector-module.md](contracts/face-detector-module.md)).
- [X] T071 [P] Write `packages/core/src/live/lens.test.ts`: `defaultLens` (front, else back, else null, FR-007), `canSwitchLens` (FR-009), mirrored iff front (FR-008); `cameraSetFromPositions` maps `front`/`back` and counts `external` as back only when no built-in back exists (A-15). (Moved from US4: US1 needs `cameras-detected`.)
- [X] T073 [P] Write `src/adapters/camera/camera-devices.test.ts`: the VisionCamera device factory positions map to a `CameraSet`. (Moved from US4.)

### Implementation

- [X] T010 [P] Implement `packages/core/src/i18n/messages.ts` (`MessageKey` union, `Messages` type, `createMessages`) and `packages/core/src/i18n/en.ts` (`EN_MESSAGES`); export from `packages/core/src/i18n/index.ts`. Makes T005 pass.
- [X] T011 [P] Implement `packages/core/src/live/settings.ts` (`LiveSettings`, `DEFAULT_LIVE_SETTINGS`, `SettingsSource`, `CONSTANT_SETTINGS`) per data-model.md `LiveSettings.boxColor`, `LiveSettings.boxWidthPx`, `LiveSettings.textColor`, `LiveSettings.fontScale`, `LiveSettings.performanceMode`, `LiveSettings.analysisTimeS`. Makes T006 pass.
- [X] T076 [P] Implement `packages/core/src/live/lens.ts` (`Lens`, `CameraSet`, `defaultLens`, `canSwitchLens`, `isMirrored`, `cameraSetFromPositions`) per data-model.md `CameraSet` and `Lens`; export from `packages/core/src/live/index.ts`. Makes T071 pass. Must be done before T013.
- [X] T078 [P] Implement `src/adapters/camera/camera-devices.ts` (`createDeviceFactory()` → `CameraSet` via `cameraSetFromPositions`). Makes T073 pass.
- [X] T012 Implement `packages/core/src/classifiers/definition.ts` (`ClassifierDefinition`, `Catalogue`, `DEFAULT_CLASSIFIER_ID`) and `packages/core/src/classifiers/catalogue.ts` (`CATALOGUE_002 = [AGE]`) per data-model.md `ClassifierDefinition.id`, `ClassifierDefinition.nameKey`, `ClassifierDefinition.models`, `ClassifierDefinition.primaryCropMode`, `ClassifierDefinition.topLabels`, `ClassifierDefinition.display`. `AGE.display` is a placeholder that throws `not implemented` until T032; export from `packages/core/src/classifiers/index.ts`. Makes T007 pass.
- [X] T013 Implement `packages/core/src/live/screen-state.ts` skeleton: `LiveScreenState` with every field in data-model.md (`LiveScreenState.permission`, `LiveScreenState.cameras`, `LiveScreenState.lens`, `LiveScreenState.explanationAcknowledged`, `LiveScreenState.requesting`, `LiveScreenState.foreground`, `LiveScreenState.focused`, `LiveScreenState.sourceError`, `LiveScreenState.analysisError`, `LiveScreenState.classifierId`), the initial state in T008, the event union, `liveScreenReducer` for the events covered by T008 (including `cameras-detected`, using `defaultLens` from T076), `screenMode` (the modes in T008; the permission and no-camera rows are added by US2/US4 in table order), `shouldRunCamera`. Also define `ResetReason` in `packages/core/src/live/reset.ts` per data-model.md `ResetReason`. Export from `packages/core/src/live/index.ts`. Makes T008 pass.
- [X] T014 Create the local Expo module `modules/face-detector/`: `expo-module.config.json`, `index.ts` (`detectFaces`, `FaceDetectorOptions`, `FaceBox`), `__mocks__/index.ts` (Jest mock returning `[]` by default, overridable), `android/build.gradle` + `android/src/main/java/expo/modules/facedetector/FaceDetectorModule.kt` (RGBA → `ARGB_8888` `Bitmap` → `InputImage.fromBitmap(bitmap, 0)`; landmarks/contours/classification NONE; `setMinFaceSize`; FAST/ACCURATE detector per mode created lazily and closed in `OnDestroy`; rejects `ERR_FACE_DETECTION`), `ios/FaceDetectorModule.swift` + `ios/FaceDetector.podspec` (depends on `GoogleMLKit/FaceDetection`; RGBA → `CGImage` premultiplied-last → `UIImage` → `MLKVisionImage` orientation `.up`; `lround` on frames). Frame bytes are never kept, written or logged (FR-021). Reuse the ML Kit versions already linked by `@react-native-ml-kit/face-detection`; add no `.so`. Makes T009 (wrapper part) pass.
- [X] T015 Implement `src/adapters/face-detection/live-detector.ts` (`createLiveDetector(performanceMode)` → core `detectFaces(frame)` port). Makes T009 pass.
- [X] T016 Run `npx expo prebuild --clean` locally for Android only to confirm `modules/face-detector` autolinks (do not commit `android/`); the iOS build is proven in CI (Phase 9).

**Checkpoint**: core seams exist and are tested; the native module compiles on Android; `npm run verify:fast` is green.

---

## Phase 3: User Story 1 - See my apparent age live (Priority: P1) MVP

**Goal**: with permission granted (injected) and the fake source replaying a one-face fixture, the
launcher screen draws the shoulder-width box on the largest face and shows "Apparent age: …",
throttled to 100 ms and averaged over 5 s; a no-face frame clears both. Camera and fake frames share
one pipeline.

**Independent Test**: launch the test build with `fixture: age/pipeline-03`, `fps: "15"`; `face-box`
and `live-result` ("Apparent age…") appear within 5 s of `main-screen`. Relaunch with
`age/pipeline-03,synthetic/gradient`, `loop: "false"`: `no-face` appears and box and result disappear.
Core Jest covers throttling, frame dropping, averaging and every reset reason.

### Tests for User Story 1 (write first, see them fail)

- [X] T017 [P] [US1] Write `packages/core/src/live/select-face.test.ts` for `selectFace`: empty input → null; faces narrower than `0.1 × frameWidth` dropped (a face exactly at 10% is kept; height ignored, A-1); largest `faceArea` wins; exactly equal areas → nearest box centre to frame centre (squared distance); still equal → detector order; custom `minFaceRatio`.
- [X] T018 [P] [US1] Write `packages/core/src/live/averaging.test.ts` for `AveragingWindow`: mean per label over samples with `timestampMs >= nowMs − windowMs`; samples older are dropped only for the labels being merged; returns only the labels in the new scores (FR-039 top-two behaviour); per-model separation (two models keep separate histories); `clear()` removes every sample (SC-005); `windowMs` from `round(analysisTimeS) × 1000` with 4.6 s → 5000.
- [X] T019 [P] [US1] Write `packages/core/src/classifiers/age.test.ts` for `ageLines` (A-8): stable descending sort (ties keep label order); `"Infant"` → 0 in headline and range; float32 accumulation stops after the label where the total is `> 0.33` (test exactly 0.33 does not stop); single-label coverage → `"Apparent age: 8"`; range → `"Apparent age: 8 years (5 to 12)"`; uses the `Messages` keys `age.apparent`, `age.years`, `age.to`; and `AGE.display` returns the same lines from a `Map` of averaged scores using the AgeModel5 labels from `packages/core/src/models/labels.ts`.
- [X] T020 [P] [US1] Write `packages/core/src/live/pipeline.test.ts` with fake `detectFaces`/`classify` ports and synthetic frames (contracts/live-pipeline.md "Invariants tested in Jest"): per-frame outcomes `no-face`, `tracked`, `classified`, `failed`, `dropped`; concurrent `process` calls → only the first calls the ports, the rest resolve `dropped`; at most one `classify` per 100 ms of frame time, box updated on every non-dropped face frame (FR-016); box equals `expandedBoundingBox(face, w, h, 'shoulders')` and the classified tensor equals `buildInputTensor(cropFace(frame, face, 'shoulders'))` (FR-014); multi-face frame boxes and classifies only the largest (US1 AC4); a static input gives identical `lines` once the window is full (US1 AC5, SC-005); one test per `ResetReason` named `reset <reason>` proving no earlier sample affects a later result and the throttle is cleared (SC-005, FR-018); `setClassifier` with a different classifier resets, same classifier does not; `setSettings` resets only when `analysisTimeS` changes; `topLabels: 2` keeps only the current top two labels each averaged over its own samples (FR-039); failure handling: single failure keeps lines, failures spanning `≥ windowMs` after a face was seen set `analysisError`, the next success clears it, failures before any face never set it (A-3); `process` never rejects; `accessibleText` is `"Age. <lines>"`, `"No face detected"` or `""` (FR-030); `subscribe` gets every published state.
- [X] T021 [P] [US1] Write `packages/core/src/live/mapping.test.ts` for `frameRectToView` (cover fit for a wider and a taller view, centring offset, mirroring swaps left/right, clipping to the view, null when fully outside) and `resultFontSize` (22 × scale, 18 × scale when `3 × 22 × lineCount ≥ availableHeight`, A-9).
- [X] T022 [P] [US1] Write `packages/core/src/live/metrics.test.ts` for `LiveMetrics`: `firstResultMs` from the first face frame to the first lines, rolling 2 s `resultsPerSecond` and `boxUpdatesPerSecond`, `droppedFrames`, `processedFrames`; reset on `camera-restarted`; nothing but numbers is stored (FR-021).
- [X] T023 [P] [US1] Extend `src/adapters/camera/camera-frame-source.test.ts`: `MAX_CAMERA_FPS` is 15 and the default rate is 15; `start()` never calls the permission request and fails with `permission-denied` when the status is not authorized (research §3); `pushFrame` emits RGBA frames whose longest side is 480.
- [X] T024 [P] [US1] Extend `src/adapters/launch-args.test.ts` and `src/testing/fake-frame-source.test.ts`: `fixture` accepts a comma-separated list replayed in order as one sequence (A-16, `loop: "false"` stops on the last frame); an unknown ID in the list shows `frame-source-error` naming the argument; production variant ignores the list ([contracts/test-launch.md](contracts/test-launch.md)).
- [X] T025 [P] [US1] Write `src/ui/live/live-screen.test.tsx` (jest-expo) with an injected fake frame source, fake detector port and fake model runner, permission granted and both cameras: `face-box` and `live-result` appear with "Apparent age" text; `live-result-line-0` holds the first line; a two-face detector draws one `face-box` around the larger face; a no-face frame removes `face-box` and `live-result` and shows the hidden `no-face` element (FR-025); AppState `background` stops the source and `active` restarts it with an empty window (FR-036, FR-018 camera restart); blur/focus does the same; a source error shows `camera-unavailable` and `camera-retry` restarts; an analysis error shows `analysis-unavailable` and `analysis-retry` restarts (A-23); a model-load failure shows `analysis-unavailable` immediately (A-24); `global.fetch` is never called during a session (SC-009); root keeps `main-screen` (A-20); no bottom-bar entry for Gallery, Take Picture or Share and no top-bar icon is rendered (A-14).
- [X] T026 [P] [US1] Write `src/ui/live/face-box-overlay.test.tsx` and `src/ui/live/result-text.test.tsx`: the box renders a shadow copy and a coloured box using `boxColor`/`boxWidthPx` (converted with `PixelRatio`) and radius 10 at the `frameRectToView` position; the result stack is in the bottom start corner above the bottom bar with the A-10 text shadow and `textColor`; font size from `resultFontSize`; a long line renders with a hanging indent after its first visual line (FR-022-FR-024).
- [X] T027 [P] [US1] Extend `tests/repo/testing-stubs.test.ts` expectations (if it lists modules explicitly) and `src/testing-stub/*.test.ts` for the two new US1 surfaces: `src/testing-stub/fake-preview.tsx` and `src/testing-stub/test-diagnostics.tsx` export the same names as their `src/testing/` modules and render `null`.
- [X] T028 [P] [US1] Extend `src/testing/golden-runner.test.ts`: the runner picks the face with `selectFace` (FR-041) — with a fake detector returning two faces of equal area it picks the one nearest the frame centre, and a face narrower than 10% of the frame width is not picked.
- [X] T029 [P] [US1] Extend `tests/repo/e2e-flows.test.ts`: the flow list includes `live-age.yaml`; `CONTRACT_IDS` adds the testIDs from [contracts/live-screen.md](contracts/live-screen.md) § Stable testIDs and the diagnostics strip; `live-age.yaml` carries the `16kb` tag (FR-038).

### Implementation for User Story 1

- [X] T030 [P] [US1] Implement `packages/core/src/live/select-face.ts` (`selectFace`) per data-model.md `selectFace`, reusing `faceArea` from `packages/core/src/golden/census.ts`; change `largestFace` in `packages/core/src/golden/census.ts` to delegate to the same area rule without changing its own tested behaviour. Makes T017 pass (and existing `census.test.ts` stays green).
- [X] T031 [P] [US1] Implement `packages/core/src/live/averaging.ts` (`AveragingWindow`) per data-model.md `AveragingWindow` and `ClassificationSample.timestampMs`. Makes T018 pass.
- [X] T032 [P] [US1] Implement `packages/core/src/classifiers/age.ts` (`ageLines`, `AGE` with `display`) and replace the placeholder in `packages/core/src/classifiers/catalogue.ts`. Makes T019 pass.
- [X] T033 [P] [US1] Implement `packages/core/src/live/mapping.ts` (`frameRectToView`, `resultFontSize`) per data-model.md "Overlay geometry". Makes T021 pass.
- [X] T034 [P] [US1] Implement `packages/core/src/live/metrics.ts` (`LiveMetrics`) per data-model.md `LiveMetrics`. Makes T022 pass.
- [X] T035 [US1] Implement `packages/core/src/live/pipeline.ts` (`LivePipeline`, `LivePipelinePorts`, `LivePipelineOptions`, `FrameOutcome`, `LiveViewState`) exactly per [contracts/live-pipeline.md](contracts/live-pipeline.md) "Behaviour per frame", using `selectFace`, `expandedBoundingBox`, `cropFace`, `buildInputTensor`, `AveragingWindow` and `LiveMetrics`; state fields per data-model.md `LivePipeline` internal state and `LiveViewState.frameSize`, `LiveViewState.box`, `LiveViewState.lines`, `LiveViewState.noFace`, `LiveViewState.accessibleText`, `LiveViewState.analysisError`, `LiveViewState.metrics`. Export everything from `packages/core/src/live/index.ts`. Makes T020 pass.
- [X] T036 [US1] Switch `src/testing/golden-runner.ts` from `largestFace` to `selectFace(faces, width, height)` (FR-041) in both detection branches (`deps.detectFaces` and the single-face `deps.detectFace` fallback, which passes its face through `selectFace` too), and make `detectLargestFace` in `src/adapters/face-detection/ml-kit-detector.ts` use `selectFace` with the decoded image size or remove it if unused (keep `ml-kit-detector.test.ts` green or update it to the new rule, never weaken it). Makes T028 pass. No golden reference may change: the golden lanes in Phase 9 prove it; if any reference would change, stop and record it as a finding instead of re-recording.
- [X] T037 [US1] Update `src/adapters/camera/camera-frame-source.ts`: `MAX_CAMERA_FPS = 15`, default 15, `start()` no longer requests permission and fails with `permission-denied` when not authorized, longest side 480. Makes T023 pass.
- [X] T038 [US1] Create `src/adapters/camera/live-camera-view.tsx`: VisionCamera 5.2.5 `<Camera>` with a preview output (`resizeMode: 'cover'`, mirrored for the front lens) and a frame output (`useFrameOutput` from `react-native-vision-camera-worklets`, `pixelFormat: 'rgb'`, `targetResolution` 640x480, `enablePhysicalBufferRotation: true`, `enablePreviewSizedOutputBuffers: true`); the `onFrame` worklet throttles to the source rate, converts with `cameraFrameToRgba` to longest side 480, disposes the native frame and hands the copy to JS with `scheduleOnRN` → `CameraFrameSource.pushFrame`; device errors become `source-error`. Covered by T025 through the source interface and by the manual A-17 check (a real camera cannot run in CI, Principle V).
- [X] T039 [US1] Extend `src/adapters/launch-args.ts`, `src/testing/fake-frame-source.ts` and `src/adapters/frame-source-factory.ts` for fixture lists (A-16) and expose the current fixture frame for the fake preview. Makes T024 pass.
- [X] T040 [P] [US1] Create the test-only `src/testing/fake-preview.tsx` (marker `FACEBREAK_FAKE_PREVIEW`; draws the current fake frame with `<Image resizeMode="cover">`, mirrored for the front lens) and `src/testing/test-diagnostics.tsx` (marker `FACEBREAK_TEST_DIAGNOSTICS`; renders `frame-source-id`, `frame-count`, `active-lens`, `premium-requests`, `first-result-ms`, `results-per-second`), with stubs `src/testing-stub/fake-preview.tsx` and `src/testing-stub/test-diagnostics.tsx` rendering `null`. Register both in `scripts/verify/release-guard/surfaces.json` (spec `002-live-camera-classification`, requirement `FR-040`) per [contracts/test-launch.md](contracts/test-launch.md). Makes T027 pass; `npm run verify:fast -- --only release-guard` must list them.
- [X] T041 [P] [US1] Implement `src/ui/live/FaceBoxOverlay.tsx` (testID `face-box`, `collapsable={false}`) and `src/ui/live/ResultText.tsx` (testIDs `live-result`, `live-result-line-<n>`; `accessibilityLabel` = `accessibleText`, role `text`, no `accessibilityLiveRegion`). Makes T026 pass.
- [X] T042 [US1] Implement `src/ui/live/use-live-session.ts` (frame source + `LivePipeline` + `liveScreenReducer` wiring; Age model loaded once per mount through `loadModelRunner`; `classify` port; `CONSTANT_SETTINGS` read on focus; dispatch `cameras-detected` on mount from `createDeviceFactory()` (T078) with the camera source and `{ front: true, back: true }` with the fake source (the [contracts/test-launch.md](contracts/test-launch.md) default; the `cameras` argument arrives in T079); stop on background/blur, reset `camera-restarted` on restart; retry per A-23) and `src/ui/live/LiveScreen.tsx` (root `main-screen`, `live-preview`, overlay, result, hidden `no-face` element, `camera-unavailable`/`camera-retry`, `analysis-unavailable`/`analysis-retry`, bottom bar container `bottom-bar` with the picker placeholder, diagnostics strip) and `src/ui/live/MessageScreen.tsx`. Remove `src/ui/MainScreen.tsx` and `src/ui/use-frame-source.ts` (folding their behaviour into `LiveScreen`) and update `src/ui/main-screen.test.tsx` so 001's testIDs are still asserted (A-20). Makes T025 pass.
- [X] T043 [US1] Create `src/config/built-features.ts` (`BUILT_FEATURES`: empty `ReadonlySet` of `'gallery' | 'take-picture' | 'share' | 'premium-status' | 'settings'`, A-14) and use it in `LiveScreen`.
- [X] T044 [US1] Update `app/index.tsx` to render `LiveScreen` (golden mode unchanged); keep `src/ui/golden-route.test.tsx` green.
- [X] T045 [US1] Create `e2e/flows/live-age.yaml` steps 1, 2 and 5 from [contracts/test-launch.md](contracts/test-launch.md) (tag `16kb`): launch with `fixture: age/pipeline-03`, `fps: "15"`, wait for `live-result` matching `Apparent age.*` within 5 s of `main-screen` and assert `face-box`; relaunch with `age/pipeline-03,synthetic/gradient`, `loop: "false"`, `fps: "2"`, wait for `no-face` and assert `face-box` and `live-result` are not visible. Makes T029 pass; the device run is in Phase 9.
- [X] T046 [US1] Check that 001's `e2e/flows/smoke.yaml`, `fake-sequence.yaml` and `missing-fixture.yaml` still only use testIDs the live screen renders (`main-screen`, `frame-source-id`, `frame-count`, `frame-source-error`) with permission injected as granted for the fake source (A-19 default); `tests/repo/e2e-flows.test.ts` stays green.

**Checkpoint**: MVP. `npm run verify:fast` is green; on an Android emulator `live-age.yaml` passes.

---

## Phase 4: User Story 2 - Understand and grant camera access (Priority: P1)

**Goal**: explanation before the first system prompt, denied and permanently-denied screens with
Ask again / Open settings, resume re-check, and no Take Picture/switch/Share while not granted.

**Independent Test**: launch with each injected `cameraPermission` and `permissionAnswer`; the
expected screen and buttons appear, and granting starts the live result with no further taps.

### Tests for User Story 2 (write first, see them fail)

- [X] T047 [P] [US2] Write `packages/core/src/live/permission.test.ts` for `mapPermission(platform, askedThisSession, lastAnswer)`: every row of data-model.md `PermissionStatus` table (A-6).
- [X] T048 [P] [US2] Extend `packages/core/src/live/screen-state.test.ts`: modes `explain`, `requesting`, `denied`, `permanently-denied` in table order; `continue-tapped` sets `explanationAcknowledged` and `requesting`; `permission-answered` granted → `live` with no further event (US2 AC2); `ask-again-tapped` from `denied` goes straight to `requesting` (A-7); `open-settings-tapped` does not change permission; `app-foreground` with `permission-checked` granted after `permanently-denied` → `live` (US2 AC5, FR-005); revoked while backgrounded → `denied`/`permanently-denied` without error; `bottomBarEntries` hides `take-picture`, `switch-lens` and `share` in every non-granted mode and shows `classifier-picker`, and shows `gallery` only when built (FR-006, A-14); entry order is FR-033 order.
- [X] T049 [P] [US2] Write `src/adapters/camera/permissions.test.ts`: the adapter maps VisionCamera `cameraPermissionStatus`/`requestCameraPermission` through `mapPermission` and calls `Linking.openSettings()` for Open settings.
- [X] T050 [P] [US2] Write `src/testing/fake-camera-environment.test.ts` and extend `src/adapters/launch-args.test.ts`: `cameraPermission` (`real`, `not-asked`, `granted`, `denied`, `permanently-denied`; default `granted` with the fake source, `real` with the camera) and `permissionAnswer` (`grant`, `deny`, `deny-permanently`; default `grant`) parse and drive a fake permission whose prompt answers as configured (A-19); invalid values show `frame-source-error` naming the argument; the production stub `src/testing-stub/fake-camera-environment.ts` returns the real adapters.
- [X] T051 [P] [US2] Write `src/ui/live/permission-screens.test.tsx`: `permission-explanation` with the FR-002 text and only `permission-continue`; tapping it calls the request exactly once and, on grant, `live-result` appears; `permission-denied` with `permission-ask-again` (no explanation shown again); `permission-blocked` with `permission-open-settings` calling the settings adapter (SC-004: reachable in 1 tap); the gallery sentence is absent while Gallery is not built (A-14); AppState `active` re-checks permission and starts the camera when it became granted (US2 AC5).
- [X] T052 [P] [US2] Extend `src/config/app-config.test.ts`: iOS `NSCameraUsageDescription` equals the text in [contracts/live-screen.md](contracts/live-screen.md) § Strings; no permission other than the camera is declared for this screen (FR-001).
- [X] T053 [P] [US2] Extend `tests/repo/e2e-flows.test.ts`: the flow list includes `live-permission.yaml`.

### Implementation for User Story 2

- [X] T054 [P] [US2] Implement `packages/core/src/live/permission.ts` (`PermissionStatus`, `mapPermission`) per data-model.md `PermissionStatus`. Makes T047 pass.
- [X] T055 [US2] Extend `packages/core/src/live/screen-state.ts` with the permission events, the four permission modes and `bottomBarEntries`/`topBarEntries` per data-model.md `BottomBarEntry.id`, `BottomBarEntry.visible` and `LiveScreenState.permission`, `LiveScreenState.explanationAcknowledged`, `LiveScreenState.requesting`. Makes T048 pass.
- [X] T056 [P] [US2] Implement `src/adapters/camera/permissions.ts` (status, request, `openSettings`). Makes T049 pass.
- [X] T057 [US2] Create the test-only `src/testing/fake-camera-environment.ts` (marker `FACEBREAK_FAKE_CAMERA_ENV`; permission fake now, camera set and lens label added in US4) with stub `src/testing-stub/fake-camera-environment.ts`; parse `cameraPermission` and `permissionAnswer` in `src/adapters/launch-args.ts`; register `fake-camera-environment` in `scripts/verify/release-guard/surfaces.json`. Makes T050 pass.
- [X] T058 [US2] Implement `src/ui/live/PermissionScreens.tsx` and wire it into `src/ui/live/LiveScreen.tsx` and `src/ui/live/use-live-session.ts` (permission check on mount and on `app-foreground`, request only when the camera is about to start, FR-001). Makes T051 pass.
- [X] T059 [US2] Update `app.config.ts` `NSCameraUsageDescription` to the reviewed wording. Makes T052 pass.
- [X] T060 [US2] Create `e2e/flows/live-permission.yaml` steps 1-3 from [contracts/test-launch.md](contracts/test-launch.md) (`clearState` per launch; not-asked + grant → explanation → Continue → `live-result`; denied → `permission-denied`, `permission-ask-again`, no `switch-lens`; permanently-denied → `permission-blocked`, `permission-open-settings`). Makes T053 pass.

**Checkpoint**: US1 and US2 work independently; `npm run verify:fast` is green.

---

## Phase 5: User Story 3 - Choose a classifier from the picker (Priority: P2)

**Goal**: the picker lists the catalogue in order with the current selection and lock marking;
choosing an unlocked entry resets and switches; choosing a locked one calls the premium entry point
and keeps the selection.

**Independent Test**: with `catalogue: test`, open the picker, Age is selected; choose
`test-locked` → `premium-requests` is `1` and the picker still says Age.

### Tests for User Story 3 (write first, see them fail)

- [X] T061 [P] [US3] Write `packages/core/src/classifiers/entitlements.test.ts` and `packages/core/src/classifiers/picker.test.ts`: `NOTHING_LOCKED.isLocked` is false for every id; `pickerEntries` keeps catalogue order, marks `selected`, prefixes locked names with `"* "` and gives locked entries the accessibility suffix ", locked, premium" (FR-028); `chooseClassifier` returns the chosen id for an unlocked entry, `{ selectedId: currentId, openPremium: true }` for a locked one, and the current id unchanged when re-choosing the current one (FR-029).
- [X] T062 [P] [US3] Extend `packages/core/src/live/screen-state.test.ts`: `classifier-selected` changes `classifierId`; default is `DEFAULT_CLASSIFIER_ID` (US3 AC1).
- [X] T063 [P] [US3] Write `src/testing/test-catalogue.test.ts` and extend `src/adapters/launch-args.test.ts`: `catalogue` accepts `default`/`test` (invalid → `frame-source-error`); the test catalogue is Age, `test-top-label` (unlocked, Age model, top label with %) and `test-locked` (locked); the premium double counts calls; the stub `src/testing-stub/test-catalogue.ts` returns `CATALOGUE_002`, `NOTHING_LOCKED` and no premium double.
- [X] T064 [P] [US3] Write `src/ui/live/classifier-picker.test.tsx`: `classifier-picker` button role, label "Classifier, Age", hint; opening lists `classifier-option-<id>` in order with `accessibilityState.selected` and the locked suffix (US3 AC4); choosing `test-top-label` clears `live-result` immediately and the next result comes from the new classifier (US3 AC2, FR-018); choosing `test-locked` calls the premium double once and keeps Age selected and running (US3 AC3); touch target ≥ 44×44 (FR-031).
- [X] T065 [P] [US3] Extend `tests/repo/e2e-flows.test.ts`: the flow list includes `live-controls.yaml`.

### Implementation for User Story 3

- [X] T066 [P] [US3] Implement `packages/core/src/classifiers/entitlements.ts` (`Entitlements`, `NOTHING_LOCKED`) and `packages/core/src/classifiers/picker.ts` (`PickerEntry`, `pickerEntries`, `chooseClassifier`, `OpenPremium`) per data-model.md `PickerEntry.id`, `PickerEntry.name`, `PickerEntry.locked`, `PickerEntry.selected`. Makes T061 pass.
- [X] T067 [US3] Add `classifier-selected` to `packages/core/src/live/screen-state.ts` per data-model.md `LiveScreenState.classifierId`. Makes T062 pass.
- [X] T068 [US3] Create the test-only `src/testing/test-catalogue.ts` (marker `FACEBREAK_TEST_CATALOGUE`) with stub `src/testing-stub/test-catalogue.ts`; parse `catalogue` in `src/adapters/launch-args.ts`; register `test-catalogue` in `scripts/verify/release-guard/surfaces.json`; increment the diagnostics `premium-requests` count from the double. Makes T063 pass.
- [X] T069 [US3] Implement `src/ui/live/ClassifierPicker.tsx` (button + accessible modal list, MaterialIcons from `@expo/vector-icons`) and wire it into the bottom bar and `use-live-session.ts` (`pipeline.setClassifier` on an unlocked change; `openPremium` when provided). Makes T064 pass.
- [X] T070 [US3] Create `e2e/flows/live-controls.yaml` step 1 from [contracts/test-launch.md](contracts/test-launch.md). Makes T065 pass.

**Checkpoint**: US3 works with the test catalogue; production still lists only Age.

---

## Phase 6: User Story 4 - Front and back cameras, and devices without one (Priority: P2)

**Goal**: front is default and mirrored; the switch shows only with both cameras and resets the
result; no camera → "No camera detected", no permission request.

**Independent Test**: with `cameras: front,back`, `switch-lens` is visible, `active-lens` reads
`front`, tapping it gives `back` and a result again; with `cameras: none`, `no-camera` shows and no
explanation.

### Tests for User Story 4 (write first, see them fail)

Lens and camera-set core and the camera-devices adapter (T071, T073, T076, T078) are done in Phase 2,
because US1 needs `cameras-detected` to leave the `checking` mode.

- [X] T072 [P] [US4] Extend `packages/core/src/live/screen-state.test.ts`: `no-camera` mode wins over every other mode and no permission request is produced (FR-011, US4 AC4); `switch-lens` toggles only when both exist; `bottomBarEntries` shows `switch-lens` only with both cameras in `live`/`analysis-unavailable`; rotation-like events do not exist (lens survives).
- [X] T074 [P] [US4] Extend `src/testing/fake-camera-environment.test.ts` and `src/adapters/launch-args.test.ts`: `cameras` accepts `front,back`, `front`, `back`, `none` (default `front,back` with the fake source; invalid → `frame-source-error`); the fake source's lens label follows the active lens.
- [X] T075 [P] [US4] Write `src/ui/live/bottom-bar.test.tsx` and extend `src/ui/live/live-screen.test.tsx`: `switch-lens` role button, label "Switch camera", value "Front camera"/"Back camera", ≥ 44×44; absent with one camera; tapping stops the source, switches, restarts, clears `live-result` and resets with `lens-switched` (US4 AC2); front lens mirrors the preview and the box position (`frameRectToView` mirrored) but not the text (FR-008, US4 AC1); `cameras: none` shows `no-camera`, never calls the permission request.

### Implementation for User Story 4

- [X] T077 [US4] Extend `packages/core/src/live/screen-state.ts` with `switch-lens` and the `no-camera` mode per data-model.md `LiveScreenState.cameras` and `LiveScreenState.lens` (`cameras-detected` already exists from T013). Makes T072 pass.
- [X] T079 [US4] Extend `src/testing/fake-camera-environment.ts` (camera set, lens label) and parse `cameras` in `src/adapters/launch-args.ts`; make `src/adapters/frame-source-factory.ts` lens-aware (front/back device for the camera; mirrored label for the fake source). Makes T074 pass.
- [X] T080 [US4] Implement `src/ui/live/BottomBar.tsx` (FR-033 order, hidden entries collapse, icons from `@expo/vector-icons`) with the lens switch, and the mirroring in `LiveScreen`/`FaceBoxOverlay`/`live-camera-view.tsx`/`fake-preview.tsx`; update `active-lens` in the diagnostics strip. Makes T075 pass.
- [X] T081 [US4] Extend `e2e/flows/live-controls.yaml` with step 2 and `e2e/flows/live-permission.yaml` with step 4 from [contracts/test-launch.md](contracts/test-launch.md); `tests/repo/e2e-flows.test.ts` stays green.

**Checkpoint**: every camera set behaves per spec on the fake source.

---

## Phase 7: User Story 5 - Results a screen reader can read (Priority: P2)

**Goal**: the result and no-face state are exposed with the classifier name, and announced politely at
most once per 5 s, no repeats.

**Independent Test**: `live-result`'s accessibility label contains its drawn text with the "Age."
prefix; switching to a no-face fixture exposes `no-face`; announcement limits proven in core Jest.

### Tests for User Story 5 (write first, see them fail)

- [X] T082 [P] [US5] Write `packages/core/src/live/announcements.test.ts` for `AnnouncementGate`: 5 s shared limit for `result` and `no-face`; identical text never repeated; the first no-face after `startSession()` announced once; afterwards no-face only on a face → no-face change; `offerOneOff` always returns its text and does not consume the live limit (FR-030, FR-042, SC-006, A-5).
- [X] T083 [P] [US5] Write `src/ui/live/use-announcements.test.tsx`: when the gate returns text, `AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true })` is called; nothing else is announced; `live-result` label equals `"Age. " + drawn lines` in every rendered state (SC-006); `no-face` label is "No face detected" and is visually empty.

### Implementation for User Story 5

- [X] T084 [P] [US5] Implement `packages/core/src/live/announcements.ts` per data-model.md `AnnouncementGate.lastAnnouncedText`, `AnnouncementGate.lastLiveAnnouncementMs`, `AnnouncementGate.announcedInitialNoFace`. Makes T082 pass.
- [X] T085 [US5] Implement `src/ui/live/use-announcements.ts` and use it in `LiveScreen` (`startSession()` when the preview starts). Makes T083 pass.
- [X] T086 [US5] Extend `e2e/flows/live-age.yaml` with step 3 (copy `live-result` text; assert the accessibility label contains it).

**Checkpoint**: screen-reader exposure and announcements meet FR-030.

---

## Phase 8: User Story 6 - Rotate the device (Priority: P3)

**Goal**: portrait and landscape with the same layout; the box stays on the face; nothing resets.

**Independent Test**: rotate to landscape and back on the fake source: `live-result` and `face-box`
visible within 1 s, lens and classifier unchanged.

### Tests for User Story 6 (write first, see them fail)

- [X] T087 [P] [US6] Extend `src/config/app-config.test.ts`: `orientation` is `default` (A-21).
- [X] T088 [P] [US6] Extend `src/ui/live/live-screen.test.tsx`: a layout change to landscape dimensions re-maps the box with `frameRectToView` for the new view size, keeps the result above the bottom bar in the bottom start corner, does not stop the source, reset the pipeline, or change lens, classifier or permission (FR-035, US6 AC2).

### Implementation for User Story 6

- [X] T089 [US6] Set `orientation: 'default'` in `app.config.ts`. Makes T087 pass.
- [X] T090 [US6] Make `src/ui/live/LiveScreen.tsx` measure the preview with `onLayout` and re-map on change, with no session restart. Makes T088 pass.
- [X] T091 [US6] Extend `e2e/flows/live-age.yaml` with step 4 (`setOrientation` `LANDSCAPE_LEFT`, assert `live-result` and `face-box` within 1 s, back to `PORTRAIT`, same).

**Checkpoint**: all six stories done on the fake source.

---

## Phase 9: Polish and cross-cutting concerns

- [X] T092 Run `npm run verify:fast` and fix every failure (typecheck, lint, core-boundary, unit, secrets, release-guard listing the four new surfaces). Run `npm test -- -t "reset"` and confirm one passing test per `ResetReason`.
- [X] T093 CLOSED as not needed, not carried out (maintainer, 2026-12-31, docs/DECISIONS.md D-6). Original task: Push the branch (CI per `.github/workflows/ci.yml`) and open a draft pull request against `main` (no merge; one CI watcher polling no more often than every 2 minutes). Confirm `build-android`, `build-ios`, `native-16kb` (new worklets libraries aligned, FR-037), `golden-android`, `golden-ios` (no reference change, FR-041), `e2e-android`, `e2e-ios` (all six flows, SC-010) and `e2e-android-16kb` (`smoke`, `live-age`, SC-008). Fix code, never weaken a check.
  - Not done in this step: the implement stage must not push; the pipeline's PR and CI stages push the branch, open the draft pull request and watch CI. Not maintainer-only, so not BLOCKED.
- [X] T094 [P] Add a "Validation log" section to `specs/002-live-camera-classification/research.md` listing SC-001 (1 s), SC-002, SC-003, SC-004 and SC-007 as "not measured" pending the maintainer's reference-device run (A-17), and record the CI results from T093 (SC-001 CI bound, SC-008, SC-010).
- [X] T095 [P] Update `README.md` (live screen, new launch arguments `cameraPermission`, `permissionAnswer`, `cameras`, `catalogue`, fixture lists) and `specs/native-app-inventory.md` cross-references only if they are wrong; do not change spec behaviour.
- [X] T096 Walk [quickstart.md](quickstart.md) §1-§3 and tick each scenario row against a passing test or flow; any row without one becomes a new task.

---

## Dependencies and execution order

### Phase dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup; blocks every story.
- **US1 (Phase 3)**: after Foundational. It creates `LiveScreen`, the pipeline and `live-age.yaml`,
  which every later story wires into, so it is the MVP and comes first.
- **US2 (Phase 4)**: after Foundational; its core tasks (T047, T048, T054, T055) can run alongside
  US1, its UI tasks (T058, T060) need `LiveScreen` (T042).
- **US3 (Phase 5)**: core tasks after Foundational; UI after T042.
- **US4 (Phase 6)**: core tasks after Foundational (its lens core and camera-devices adapter, T071,
  T073, T076, T078, are in Foundational because US1 uses `cameras-detected`); T079 after T057 (same fake environment file);
  T081 after T060 and T070 (extends their flows).
- **US5 (Phase 7)**: core after Foundational; T085 after T042; T086 after T045.
- **US6 (Phase 8)**: after T042; T091 after T045.
- **Polish (Phase 9)**: after all stories.

### Within each story

- Test tasks first and failing; then core; then adapters and test-only surfaces; then UI; then the
  Maestro flow step.
- `packages/core/src/live/screen-state.ts` is edited by T013, T055, T067, T077: run these in that order.
- `src/adapters/launch-args.ts` is edited by T039, T057, T068, T079: in that order.
- `scripts/verify/release-guard/surfaces.json` is edited by T040, T057, T068: in that order.

### Parallel opportunities

- Phase 2 tests T005-T009, T071, T073 together; implementations T010, T011, T076, T078 together
  (T076 before T013).
- US1 tests T017-T029 together; core implementations T030-T034 together.
- Core work of US2-US5 (T047, T054, T061, T066, T082, T084) can run in parallel with
  US1's UI tasks, since they touch only their own core files.

## Parallel example: User Story 1

```text
Task: T017 select-face.test.ts      Task: T018 averaging.test.ts
Task: T019 age.test.ts              Task: T021 mapping.test.ts
Task: T022 metrics.test.ts          Task: T025 live-screen.test.tsx
then
Task: T030 select-face.ts           Task: T031 averaging.ts
Task: T032 age.ts                   Task: T033 mapping.ts
Task: T034 metrics.ts
then T035 pipeline.ts → T042 LiveScreen → T045 live-age.yaml
```

## Parallel example: User Story 4

```text
Task: T072 screen-state.test.ts   Task: T074 fake-camera-environment.test.ts   Task: T075 bottom-bar.test.tsx
then
Task: T077 screen-state.ts → T079 fake environment → T080 BottomBar.tsx → T081 flows
```

## Implementation strategy

### MVP first (User Story 1)

Phases 1-3 give a working live Age screen on the fake source and the real camera with permission
granted, a green gate and the `live-age` flow (also on the 16 KB lane). Stop and validate there.

### Incremental delivery

1. US1 → live Age result (MVP).
2. US2 → permission flow; the app is usable by real users on first launch.
3. US3 → picker contract for 003/006.
4. US4 → lens switch and no-camera devices.
5. US5 → screen-reader announcements.
6. US6 → landscape.
7. Polish → full CI on both platforms; reference-device criteria logged as not measured (A-17).

## Notes

- Never weaken, skip or delete a test or check to make it pass.
- No model files, fixture images or secrets are committed; no new fixture is needed (A-16).
- Reference-device criteria (SC-001 1 s, SC-002, SC-003, SC-004 2 s, SC-007) are never reported as passed until
  the maintainer's run is recorded.

---

## Phase 10: Convergence

- [X] T097 Make the "Analysis unavailable" state replace the result instead of sitting beside it: when `LivePipeline` sets `analysisError` after a full window of failed classifications (A-3) or a model-load failure (A-24), publish empty `lines` (keep the box tracking the face) so `accessibleText` no longer carries the stale result, and in `src/ui/live/LiveScreen.tsx` do not render `ResultText` while the mode is `analysis-unavailable`; the next successful classification restores the result. Add failing cases first to `packages/core/src/live/pipeline.test.ts` (lines and accessible text empty once `analysisError` is set) and `src/ui/live/live-screen.test.tsx` (`live-result` absent while `analysis-unavailable` shows, back after recovery). Today `pipeline.ts` `fail()` keeps the last lines and `LiveScreen.tsx` draws both, per spec Edge Cases "Inference fails" and Clarifications 2026-12-17 ("the result is replaced by a plain, localized 'Analysis unavailable' message") (partial)
- [X] T098 Make rate-limited live announcements catch up instead of being lost: when `AnnouncementGate.offerLive` refuses a changed result or a face-to-no-face change only because of the 5 s limit, keep it pending and announce the latest pending text once the limit has passed if it is still the current state and differs from the last announced text (one announcement, never a queue). Add a `pendingLive(nowMs)` (or equivalent) to `packages/core/src/live/announcements.ts` with failing cases first in `packages/core/src/live/announcements.test.ts` (a result change at 2 s after an announcement is announced at 5 s; a no-face at 1 s after a result is announced at 5 s if still no face; nothing is announced if the state went back to the last announced text; the shared 5 s limit still holds), and have `src/ui/live/use-announcements.ts` schedule a timer for it (cleared on unmount and session change) with a case in `src/ui/live/use-announcements.test.tsx`. Record the reading as an Assumption in `research.md` (FR-030 limits frequency; it does not let the settled result or a lost face go unannounced). Today a result that settles within 5 s of the previous announcement, or a face lost within 5 s of one, is never announced, per FR-030, US5 AC2, SC-006 (partial)

## Phase 11: Convergence

- [X] T099 Make the result's hanging indent follow the available width after a rotation or any other layout change: today `ResultLine` in `src/ui/live/ResultText.tsx` measures wrapping once per text (keyed by `index:line`) and, once split, renders the first visual line in a `Text` with no `onTextLayout`, so a static result (SC-005 keeps the text unchanged once the window is full) keeps its portrait split in landscape (a line that now fits stays broken in two) and, measured in landscape then rotated to portrait, its first part wraps again with no indent. Re-measure when the width changes (for example pass the preview width into `ResultText` and include it in the line key, or reset `split` on a container `onLayout` width change), with a failing case first in `src/ui/live/result-text.test.tsx` (a wrapped line re-rendered at a wider width shows as one line; re-rendered at a narrower width splits again with the indent on every visual line after the first), per FR-024, FR-035, US6 AC1 (partial)

## Phase 12: Convergence

- [X] T100 Clear a model-load failure when the selected classifier changes to one whose models are all loaded: today the model effect in `src/ui/live/use-live-session.ts` returns early when `missing.length === 0`, and `LivePipeline.reset('classifier-changed')` in `packages/core/src/live/pipeline.ts` keeps `modelError`, so after a classifier whose model fails to load (A-24) the user picks back a classifier that loaded earlier (for example Age) and the screen stays on "Analysis unavailable" with no result until they tap "Try again". Make the model-error state belong to the current classifier (for example call `pipeline.setModelError(false)` and reset `modelFailed` when nothing is missing, or have `setClassifier` clear `modelError` before the new classifier's load reports), with failing cases first in `packages/core/src/live/pipeline.test.ts` and/or `src/ui/live/live-screen.test.tsx` (load failure on classifier B, choose A that loaded before: `analysis-unavailable` gone and `live-result` back on the next classified frame; choosing B again still shows "Analysis unavailable"), per A-24, A-23, FR-029 (selecting an unlocked entry applies FR-018 and shows its result), spec Edge Cases "Inference fails" (partial)

## Phase 13: Review fixes

- [X] T101 Classify on a 100 ms schedule with 15 ms tolerance (`ScheduleThrottle` in `packages/core/src/live/throttle.ts`, used by `LivePipeline`) so 30 fps frames give 8 to 10 results a second (SC-002, FR-016, research A-40); tests in `throttle.test.ts` and `pipeline.test.ts`.
- [X] T102 Raise the camera rate to 30 fps, throttle camera frames once on the frame thread (`nextCameraFrameDue`), drop the second JS-side check in `CameraFrameSource.pushRgba` and stamp frames with their capture time (research A-41); tests in `camera-frame-source.test.ts`, `live-camera-view.test.tsx`, `state-machine.test.ts`, `config.test.ts`.
- [X] T103 Check SC-009 offline: `e2e/flows/live-offline.yaml` (airplane mode on Android, restored in `onFlowComplete`) and a Jest check of `fetch`, `XMLHttpRequest`, `WebSocket` and `EventSource` in `src/ui/live/live-screen.test.tsx` (research A-42).

## Phase 14: Reference-device findings (2026-12-17, research A-47, A-48)

- [X] T106 Raise Android minSdkVersion to 26 through expo-build-properties (`ANDROID_MIN_SDK` in app.config.ts; test in src/app-config.test.ts): with 24 every real-camera frame threw in `Frame.getPixelBuffer()` (A-47)
- [X] T107 Convert camera frames through 32-bit views with a per-frame column map (`cameraFrameToRgba`); byte-for-byte equivalence test against the old conversion in camera-frame-source.test.ts (A-48)
- [x] T104 Fix the first-result metric: the diagnostics strip showed `first-result-ms` 0 on the A54 while a real result took longer; add a failing test, fix, and record SC-001 on the A54 (Done 2026-12-18: LiveMetrics.resultPublished takes the publication time, research A-50; 163 ms on the A54, validation log)
- [x] T105 Reach SC-002 on the A54: overlap ML Kit detection of the next frame with classification of the current one in `LivePipeline` (still dropping frames while each stage is busy, FR-015), then measure results and box updates a second on the A54 and record them in the validation log (Done 2026-12-18: two stages, a 320 px detection copy, a 40 ms throttle tolerance and one held face, research A-49, A-51, A-52, FR-015 and FR-016 amended; 8.7 results and 13.1 box updates a second on the A54, validation log)
