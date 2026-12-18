# Research: Live Camera Classification

Phase 0 of the plan. Sections 1 to 12 record the technical decisions (Decision, Rationale,
Alternatives considered). The Assumptions section records every non-obvious choice made without a
human, under the constitution's Autopilot rule. Delegated reviews are at the end.

What earlier features already built, and this plan reuses rather than re-plans:
- 001: the `FrameSource` interface and `Frame` type (`packages/core/src/frames/`), `FakeFrameSource`
  (`src/testing/`), `CameraFrameSource` (`src/adapters/camera/`), launch arguments
  (`src/adapters/launch-args.ts`), the TFLite adapter (`src/adapters/tflite/`), the ML Kit still-image
  detector (`src/adapters/face-detection/`), the native crop geometry and model input
  (`packages/core/src/geometry/`, `packages/core/src/models/`), the verify command, the Maestro harness
  and the CI gate.
- 009: the 16 KB page-size check and 16 KB emulator lane, the release-guard registry
  (`scripts/verify/release-guard/surfaces.json`), the face census and `largestFace`.
- 010: census switch-on and post-merge housekeeping (no change needed here).

---

## 1. Where the live pipeline runs

**Decision**: the per-frame pipeline is a pure TypeScript class in the core,
`LivePipeline` (`packages/core/src/live/`). It receives `Frame`s from any `FrameSource` and calls
three injected ports: `detectFaces(frame)`, `classify(modelName, tensor)` and `now()`. It does the
frame dropping, face selection, crop, throttling, averaging, display rule, error state and
announcement policy, and emits a `LiveViewState`. The React layer only subscribes and renders.

**Rationale**: FR-020 and Principle II put throttling, averaging, reset, face selection and result
composition in the core. Async functions with injected ports run in Node under Jest with synthetic
detections and scores, so SC-005 (no sample crosses a reset) is provable by unit tests. The same class
processes fake and camera frames (Principle III).

**Alternatives considered**: running detection and inference inside a VisionCamera frame-processor
worklet (faster, but the fake source could not use the same path and the logic would sit in an
adapter); a React hook holding the logic (not testable in Node, breaks Principle II).

## 2. Face detection on live frames

**Decision**: a small local Expo module, `modules/face-detector` (Kotlin and Swift, Expo Modules API),
exposing `detectFaces(rgba: Uint8Array, width, height, options): Promise<FaceBox[]>`. It wraps
Google ML Kit face detection (Android `com.google.mlkit:face-detection`, iOS `GoogleMLKit/FaceDetection`),
which the app already links through `@react-native-ml-kit/face-detection` 2.0.1. Options match native:
landmarks, contours and classification off, `minFaceSize` 0.1, performance mode from settings
(default fast, research A-11). One detector instance is kept per performance mode and closed when the
module is released. The module receives the same RGBA `Frame` the classifier crops from, so the box
and the crop share one coordinate space (FR-014).

**Rationale**:
- The existing `@react-native-ml-kit/face-detection` takes only an image URI. Writing 10+ frames a
  second to files is too slow, and FR-021 forbids storing camera frames.
- Detecting on the `Frame` (not on the native camera buffer) means fake and real frames take exactly
  the same path, which is what Principle III asks for.
- ML Kit keeps parity with native (same detector family, same options) and with 001's pipeline-level
  golden tests.
- No new native binary is added: the module is Kotlin/Swift only and reuses ML Kit already shipped,
  which 009's 16 KB check already covers.

**Alternatives considered**:
- Third-party VisionCamera face-detector plugins (`react-native-vision-camera-face-detector` 2.1.0 and
  others): they work only on camera frames inside a worklet, not on injected frames, and their
  VisionCamera 5 support is unproven.
- A TFLite face detector (BlazeFace) run through `react-native-fast-tflite`: different boxes from ML
  Kit, so pipeline parity with native would be lost.
- Encoding frames to PNG files and calling `FaceDetection.detect(uri)`: too slow, and writes frames
  to storage.

## 3. Getting camera frames into the pipeline

**Decision**:
- Upgrade `react-native-vision-camera` 5.2.4 → **5.2.5** (current stable, patch) and add
  **`react-native-vision-camera-worklets` 5.2.5** (lockstep release, required for `useFrameOutput`)
  and **`react-native-worklets` 0.14.0** as a direct dependency (already in the lockfile through
  `react-native-reanimated` 4.8.0, whose peer range is 0.14.x; making it direct keeps one copy).
  `babel-preset-expo` adds the worklets Babel plugin when the package is installed.
- The live screen renders VisionCamera's `<Camera>` with a preview output and a frame output:
  `pixelFormat: 'rgb'`, `targetResolution` 640x480, `enablePhysicalBufferRotation: true` (frames
  arrive upright), `enablePreviewSizedOutputBuffers: true`.
- The `onFrame` worklet throttles to the frame source's rate (the only rate gate, A-41), converts the buffer to an RGBA8 image
  whose longest side is **480** (native analysed 480x360 frames, inventory §2) with the existing
  `cameraFrameToRgba`, disposes the native frame, and hands the RGBA copy to the JS thread
  (`scheduleOnRN`) with its capture time, where `CameraFrameSource.pushRgba` emits it as a `Frame`.
- `CameraFrameSource`'s cap rises from 5 fps to **30 fps** (`MAX_CAMERA_FPS`), default 30 for the live
  screen (first 15; raised by A-41). The 5 fps default of 001 stays for the smoke flows' fake source unless a flow sets `fps`.
- `CameraFrameSource.start()` no longer requests permission: the screen controller owns the prompt
  (FR-001, FR-002). `start()` fails with `permission-denied` when not authorized.

**Rationale**: SC-002 needs at least 10 box updates and 8 result refreshes a second, which 5 fps
cannot deliver; 30 fps puts a frame near every 100 ms classification slot (A-40, A-41) and leaves room
for dropped frames (FR-015). 480 px matches what native classified,
so crops have comparable detail. The preview itself is native and runs at the camera's rate whatever
the JS thread does (SC-003). Physical rotation removes orientation handling from JS.

**Alternatives considered**: YUV frames converted in JS (2.6x less bandwidth, but a YUV→RGB converter
in JS costs more than VisionCamera's native conversion at this size); keeping 5 fps (fails SC-002).

## 4. Inference

**Decision**: reuse `loadModelRunner` / `ModelRunner` from 001 (`react-native-fast-tflite` 3.0.1, CPU,
no delegate). The live screen loads the Age model once when it mounts and keeps it for the session.
The core's `classify` port is `(model, tensor) => Promise<Scores>`; the crop and the 224x224 tensor are
built in the core with `cropFace` and `buildInputTensor` (the same functions the golden runner uses,
so live preprocessing equals golden preprocessing).

**Rationale**: one inference path for golden tests and the live screen (Principle IV). Native ran
about 20 ms per inference on the reference device; with 100 ms throttling (FR-016) the JS thread has
ample headroom.

**Alternatives considered**: `runSync` inside a worklet (see §1).

## 5. Face selection and parity with golden tests

**Decision**: a new core function `selectFace(faces, frameWidth, frameHeight, minFaceRatio = 0.1)`:
drops faces narrower than 10% of the frame width (A-1), then picks the largest `faceArea` (009's area
function, detector coordinates); exact ties go to the box centre nearest the frame centre (squared
Euclidean distance), then to detector order. 001's golden runner switches from `largestFace` to
`selectFace` (FR-041); `largestFace` stays as a thin wrapper used by the census code. Existing
references all have one face (checked: no pipeline reference has `faceCount > 1`), so no golden
output changes.

**Rationale**: FR-013 and FR-041 require one function for both. The width filter repeats ML Kit's
own filter so that a detector without that option (or a test double) behaves the same.

**Amended in the CI stage**: the default `minFaceRatio` is now 0 (no box filter of its own). CI's
golden run showed ML Kit, given `minFaceSize` 0.1, returns faces whose box is slightly narrower than
10% of the image (age/pipeline-03, ancestry/pipeline-01); native classifies those, so the extra box
filter turned them into "no face" and broke pipeline parity. See A-1.

## 6. Throttling, averaging and resets

**Decision** (all in `packages/core/src/live/`):
- **Frame dropping** (FR-015): `LivePipeline.process(frame)` returns immediately with `dropped` while
  a previous frame is still in progress. Nothing is queued.
- **Throttle** (FR-016): classification runs on a 100 ms schedule with 15 ms tolerance for frame
  timing (A-40; first planned as a strict `frame.timestampMs >= lastClassifiedAt + 100`).
  Between runs the box still follows the latest selected face, and the last lines stay.
- **Averaging window** (FR-017, FR-039): `AveragingWindow` keeps, per model and per label, a list of
  `(timestampMs, score)`. Native parity: on each merge, samples with
  `timestamp < now - round(analysisTimeS) * 1000` are dropped for the labels being merged, the new
  sample is added, and each merged label's mean is returned (`ClassificationTracker.merge`). Labels not
  in the new classification are not returned, which gives the Emotions top-two rule of FR-039 for
  free. Timestamps are frame timestamps, so tests are deterministic.
- **Resets** (FR-018): one `reset(reason)` method, called on classifier change, a processed no-face
  frame, lens switch, camera restart and analysis-time change. It also clears the throttle so the
  next face is classified on its first frame (SC-001).
- **Display rule**: Age is ported from `AgeClassifierProcessor` (A-8).

## 7. Screen state, permission and cameras

**Decision**: a pure reducer `liveScreenReducer` in the core (`packages/core/src/live/screen-state.ts`)
holds permission status, cameras present, active lens, app foreground state, whether another screen
covers this one, and pipeline errors, and derives the screen mode and the bottom-bar entries
(contracts/live-screen.md). Adapters only feed events in:
- **Permission adapter** (`src/adapters/camera/permissions.ts`): VisionCamera
  `cameraPermissionStatus` / `requestCameraPermission`, `Linking.openSettings()`. Mapping in A-6.
- **Camera list adapter**: `VisionCamera.createDeviceFactory()` → positions present (`front`, `back`;
  `external` counts as back, A-15).
- **Lifecycle**: React Native `AppState` (foreground/background) and expo-router focus
  (`useFocusEffect`) for "covered by another screen" (FR-036).

**Rationale**: every branch of US2 and US4 is a reducer transition that Jest can walk without a device;
the UI and Maestro only need to confirm the wiring.

## 8. Rendering the overlay

**Decision**:
- Preview: VisionCamera preview with `resizeMode: 'cover'` for the camera; for the fake source, a
  test-only `FakePreview` that draws the current fixture frame with `<Image resizeMode="cover">`.
- Box: two absolutely positioned `View`s with `borderRadius` and `borderWidth` (a black shadow copy
  offset like native's `setShadowLayer(5, -5, 5)`, then the coloured box). No new drawing library.
  The rectangle is mapped from frame coordinates to view coordinates by a core function
  `frameRectToView(rect, frame, view, { fit: 'cover', mirrored })`, which also clips it to the
  visible preview (Edge Cases).
- Mirroring (FR-008): for the front lens the preview is mirrored by VisionCamera, and the mapped box
  is mirrored by `frameRectToView`. Text is never mirrored.
- Result text: a bottom-start stack of `Text` lines above the bottom bar, inside the safe area, with a
  text shadow for legibility (FR-024). Size: native rule ported (A-9).
- Hanging indent (FR-024): each result line renders its first visual line, then the rest with an
  indent, using `onTextLayout` to find the first line break.

**Alternatives considered**: `react-native-svg` or Skia for the box (new native dependency for a
rectangle); drawing results on the frame (inaccessible, FR-030).

## 9. Classifier picker, catalogue, entitlements and settings contracts

**Decision**: the core defines the interfaces later features plug into (contracts/catalogue.md):
- `ClassifierDefinition` (id, name key, models with crop modes, display rule) and a catalogue array.
  002 ships one entry, Age. 003 adds the rest.
- `Entitlements` (`isLocked(classifierId)`): 002 ships "nothing locked". 006 replaces it.
- `openPremium()` entry point: absent until 006 (premium icon hidden, FR-034); tests inject a double.
- `LiveSettings` with native defaults; 002 reads a constant provider; 007 replaces it with stored
  settings and fires change events.
- The picker is a button showing the current classifier that opens an accessible list (modal). No
  new dependency.

## 10. Accessibility and announcements

**Decision**: a pure `AnnouncementGate` in the core implements FR-030/FR-042 (5 s live limit, no
repeats, one-off messages exempt). The UI layer calls
`AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true })`, which queues behind
the user's current speech on iOS (polite) and is polite on Android. The result container also has
`accessibilityLiveRegion="none"` so Android does not double-announce, and an `accessibilityLabel`
equal to the classifier name plus the drawn text.

## 11. Testing strategy

- **Core Jest** (`packages/core/src/live/*.test.ts`): selection, throttle, averaging, resets (every
  FR-018 event), Age display rule (including Infant and the 33% boundary), error state, announcement
  gate, screen reducer, bottom-bar entries, coordinate mapping and mirroring.
- **App Jest** (`jest-expo`): `LiveScreen` with a fake frame source, fake detector and fake model
  runner; picker; permission screens; camera switch; AppState transitions; the face-detector module
  wrapper with the native module mocked.
- **Maestro**: three flow files covering every user story's primary scenario, to keep the iOS job inside
  its time budget (A-18): `live-age.yaml` (US1, US5, US6; tagged `16kb`), `live-permission.yaml` (US2,
  US4 AC4), `live-controls.yaml` (US3, US4).
- **Golden**: unchanged references; the pipeline golden runner switches to `selectFace` and must stay
  green on Android and iOS.
- **Release guard**: new test-only surfaces registered (contracts/test-launch.md).
- **16 KB**: the new native libraries (VisionCamera worklets, react-native-worklets) are covered by
  the existing check; `live-age.yaml` runs on the 16 KB emulator lane (FR-038, SC-008).

## 12. Performance measurement

**Decision**: the pipeline records time to first result, refresh and box-update rates, and dropped
frames (`LiveMetrics`, in memory only, never logged with images or results, FR-021). Test builds show
them in the diagnostics strip so a Maestro flow can assert the CI bound of SC-001 (5 s). The reference
device bounds (SC-001 1 s, SC-002, SC-003, SC-007) are checked by a recorded manual run on the
maintainer's Samsung Galaxy A54, as 001 did for the real camera (001 A-2). See A-17.

---

## Assumptions

Recorded under the constitution's Autopilot rule (no human available). A-1 to A-5 were answered in
`spec.md` → Clarifications → Session 2026-12-17; A-6 onward were decided while planning.

- **A-1 Minimum face size is a width ratio** (FR-012). Native passes `setMinFaceSize(0.1f)` to ML Kit
  (`FaceDetectorProcessor.kt`), whose option is the ratio of head width to image width. The rewrite
  keeps that meaning; an adapter for a detector without that option must filter by box width / frame
  width. The ML Kit detectors (live and stills) get `minFaceSize` 0.1 and `selectFace` adds no box
  filter of its own (default ratio 0): ML Kit's head-width test is not the same as box width / frame
  width, and native classifies every face ML Kit returns, as the golden pipeline references show.
- **A-2 Face-selection ties are exact** (FR-013). Only exactly equal box areas tie; then nearest box
  centre to the frame centre; then detector order. No tolerance band live: near-ties matter only for
  golden comparability, which 001/009 already handle by excluding near-tie pipeline fixtures. Native
  takes the first face ML Kit returns, so there is no native rule to copy.
- **A-3 Classification error state** (Edge Cases). Triggered only when a face has been in view and
  every classification attempt over one full analysis window failed. It shows "Analysis unavailable"
  with a retry that restarts the camera pipeline, and clears by itself on the next success. A distinct
  message from "Camera unavailable" is used because the camera itself is working. Native logs and
  toasts each failure, which the spec already rejects.
- **A-4 Landscape layout equals portrait** (FR-035). From inventory §2 "Orientation" and the native
  `layout-land/activity_vision_live_preview.xml`, which differs from portrait only by
  `fitsSystemWindows`.
- **A-5 No-face announcements share the live 5-second limit** (FR-030). Announced once when the
  preview first starts with no face, then only on a face-to-no-face change and never more than once
  every 5 seconds counting result announcements, so flickering faces cannot flood a screen reader.
  Native has no announcements.
- **A-6 Permission status mapping.** VisionCamera reports `not-determined`, `authorized`, `denied`,
  `restricted`. On Android it reports `not-determined` again after a soft denial (it can still ask) and
  `denied` only when permanently denied; on iOS a refusal is always permanent. The core maps:
  `authorized` → granted; `denied` or `restricted` → permanently denied; `not-determined` → not asked,
  unless the app already asked in this session and the answer was no, then denied (can ask again).
  The "asked this session" flag is not persisted: after a relaunch, a soft-denied Android user sees
  the explanation again before the next prompt, which is acceptable (and more polite) than persisting
  state for it.
- **A-7 Explanation only before the first prompt of a session.** "Ask again" from the denied state
  goes straight to the system prompt (the user has already read the explanation).
- **A-8 Age display rule details.** Labels are sorted by averaged score, descending, with a stable sort
  (ties keep model label order), as Kotlin's `sortByDescending`. The 33% walk accumulates in float32
  (`Math.fround`) and stops when the running total is strictly greater than 0.33, as native. "Infant"
  is 0 in both the headline age and the range. The English fragments are native's: "Apparent age:",
  "years", "to". The core builds lines from message keys; 008 translates them.
- **A-9 Text size and units.** Native draws 60 px text (50 px fallback) on a canvas in device pixels;
  on the reference device (density 2.625) that is about 23 dp. The rewrite uses a base of **22 dp**
  and a fallback of **18 dp** (native's 50/60 ratio), times the font-size setting. Native's fallback
  rule is kept: use the fallback when `3 × base × lineCount ≥ available height`. Box width and corner
  radius settings (default 5, radius 10) stay in device pixels as native and are converted with
  `PixelRatio`. 007 owns the settings and may restate the units.
- **A-10 Result text shadow.** Text gets a black shadow offset (-2 dp, 2 dp) with radius 3 dp,
  matching native's `setShadowLayer(5, -5, 5, BLACK)` in px, so white text stays readable on white
  backgrounds (FR-024).
- **A-11 Detection performance mode.** Native's default "Fast and accurate" is ML Kit
  `PERFORMANCE_MODE_FAST`; "Slow and even more accurate" is `ACCURATE`. Live detection uses fast until
  007 adds the setting. Still images (004 and the golden runner) keep accurate, as 001 decided.
- **A-12 Frame size 480.** Live frames are scaled to 480 px on the longest side (native analysed
  480x360). The fake source replays fixtures at their stored size (pipeline fixtures are at most
  512 px), so both are in the same range.
- **A-13 Frame rate 15 fps** (superseded by A-41: 30 fps). The camera frame source delivers at most
  15 frames a second to JS; the pipeline drops frames while busy. The claim that this is enough for
  SC-002 was wrong: with a 100 ms throttle, frames 66.7 ms apart give one result every 133 ms (7.5 a
  second). Maestro flows that need results set the fake source to `fps: 15`.
- **A-14 Entry points not yet built are hidden, including Gallery.** FR-006 and FR-011 say Gallery is
  offered when permission is denied or there is no camera, but FR-034 hides entry points whose feature
  is not built. Until 004 merges, Gallery is hidden everywhere, and the denied and no-camera messages
  leave out the sentence about the gallery (the message has a variant with and without it). The same
  applies to Take Picture (004), Share (005), the premium icon (006) and the settings gear (007). The
  bottom-bar logic is written and tested with all entries so that each feature only switches its
  entry on.
- **A-15 External cameras count as back cameras.** VisionCamera reports `external` (for example a USB
  camera); it is treated as a back camera (not mirrored) and is used only when no built-in camera of
  that position exists.
- **A-16 Composite fake fixtures instead of new private images.** Face-then-no-face sequences are
  built from existing fixtures: the `fixture` launch argument accepts a comma-separated list of
  fixture IDs (for example `age/pipeline-03,synthetic/gradient`) replayed in order. No new private
  image is needed for 002, so no fixture approval or push to `faces-ml-models` is needed.
  Multi-face behaviour (US1 AC4) is covered by core and app Jest tests with a fake detector, because
  no approved fixture has more than one face (checked: every pipeline reference has `faceCount` 1);
  this is allowed since it is not a Maestro primary scenario.
- **A-17 Reference-device performance is a manual, recorded check.** CI emulators cannot measure the
  reference-device bounds. Maestro asserts the CI bound (first result within 5 s); unit tests prove the
  throttle and drop rules; the maintainer's A54 run records SC-001 to SC-003 and SC-007 in this file's
  validation log after merge. This needs no money or credentials, so it is not a blocker; until it is
  recorded, those criteria are reported as "not measured", never as passed.
- **A-18 Three Maestro flow files.** Each iOS flow pays 1 to 2 minutes of driver start-up (001 research
  §11), and the iOS job has a 45-minute ceiling. Grouping the six primary scenarios into three files
  (several `launchApp` steps each, `clearState` only where permission state matters) keeps the job
  inside its budget while still covering every story on both platforms (SC-010).
- **A-19 Injected permission uses a fake prompt.** In test builds, `cameraPermission=<state>` replaces
  the OS permission with a fake whose "system prompt" answer comes from `permissionAnswer=grant|deny|
  deny-permanently` (default `grant`). Real system dialogs differ by OS version and language and would
  make flows flaky; the spec allows injecting the state change. When `cameraPermission` is absent and
  the source is fake, the permission is injected as granted, so 001's flows keep working.
- **A-20 001 testIDs kept.** `main-screen`, `frame-source-id` and `frame-count` are a contract
  (001 contracts/test-build-launch.md). The live screen's root keeps `main-screen`; the other two move
  into a test-only diagnostics strip (also showing `active-lens`, `premium-requests` and metrics),
  which production builds replace with an empty stub.
- **A-21 Orientation.** `app.config.ts` changes `orientation` from `portrait` to `default`. Android's
  activity already handles orientation changes without restart (Expo's default `configChanges`), so the
  camera session, classifier and lens survive rotation; the averaging window is reset only if the camera
  restarts (FR-018).
- **A-22 Wording language.** English copy follows the spec's spelling ("analyse"). 008 owns
  translations and may normalise spelling per locale.
- **A-23 Retry restarts the pipeline.** "Try again" (camera or analysis unavailable) stops the frame
  source, resets the pipeline and starts the source again; it does not reload models unless loading
  failed.
- **A-24 Model loading failure.** If the Age model cannot be loaded, the screen shows "Analysis
  unavailable" immediately (not after a window), with retry. This cannot happen in a correct build but
  must not crash.
- **A-25 Initial screen state and early camera detection** (analysis finding). The reducer starts
  with `permission: 'not-asked'`, `cameras: 'unknown'`, `lens: null`, `explanationAcknowledged` and
  `requesting` false, `foreground` and `focused` true, no errors and `classifierId` the default. The
  screen leaves `checking` only on `cameras-detected`, so that event, `defaultLens` and the
  camera-devices adapter are built in the foundational phase rather than with US4; US4 adds only the
  lens switch, the `no-camera` mode and the injected camera set.

Added during implementation (iteration 1):

- **A-26 The Age model is bundled in every variant.** The live screen needs `AgeModel5.tflite` in
  production, while 001's model map (`src/testing/models.generated.ts`) is test-only. `npm run
  fixtures:map` now also writes `src/adapters/models/bundled-models.generated.ts` (gitignored, no
  test marker) and `src/adapters/models/bundled-models.ts` loads from it. Labels come from the model
  file's metadata (`extractLabels`), as the native app reads them, so the app does not depend on
  `golden/models.lock.json` at run time; `tests/repo/model-labels.test.ts` checks that core's
  `AGE_MODEL5_LABELS` equals the lock file's labels.
- **A-27 `expo-font` added.** `@expo/vector-icons` 15.1.1 (picker and bar icons, Material icons as in
  the native app) has `expo-font` as a peer dependency; `expo-font` 58.0.12 is the SDK 58 version.
  It is a project-local dependency pinned exactly; the plan did not list it.
- **A-28 Camera default frame rate lives in the core config.** `DEFAULT_CAMERA_FPS` in
  `packages/core/src/frames/config.ts` (15, now 30 by A-41), so `frameSource=camera` without `fps`
  uses it;
  the fake source keeps 001's default of 5 fps. 001's config test was updated to the new default,
  which is a spec change (A-13), not a weakened check.
- **A-29 Frames are un-mirrored in the worklet.** The camera uses `mirrorMode="auto"` (mirrored on
  the front lens). With `enablePhysicalBufferRotation` VisionCamera 5 mirrors the front buffer itself
  and reports `frame.isMirrored = false` (its documented rule: `isMirrored` is true only when the
  output is mirrored but the buffer is not). The worklet therefore flips the RGBA copy when the lens
  is front and `isMirrored` is false, so the pipeline always works on the real (unmirrored) image and
  only the overlay mirrors, as the native app does. This cannot run in CI (Principle V); the
  reference-device check (A-17) confirms the box sits on the face with the front lens.
- **A-30 Ties in the Age display follow the model's label order.** `AGE_MODEL5_LABELS` is the
  model's own order ("1" to "100" sorted as strings, then "Infant"), and the stable sort keeps that
  order for equal scores, like native's stable `sortedByDescending`.
- **A-31 Fixture errors keep 001's error screen.** A launch-argument or fixture error renders
  `frame-source-error` without `main-screen` (001's `missing-fixture.yaml` asserts this), not the
  live screen's camera-unavailable message.
- **A-32 Injected "denied" uses a refused-before flag.** VisionCamera reports a once-refused iOS
  permission as `denied` but a once-refused Android permission as `not-determined`. The fake
  `cameraPermission=denied` therefore reports `not-determined` with `previouslyRefused`, which the
  mapping turns into `denied` (the "Ask again" screen), while `permanently-denied` reports `denied`
  (the "Open settings" screen), so both platforms' real behaviour is covered.
- **A-33 Camera detection function name.** The tasks name the camera-devices adapter
  `createDeviceFactory()`; the module exports `detectCameraSet()` and keeps `createDeviceFactory` as
  an alias so both names in the documents resolve.
- **A-34 Live screen test helpers.** The Jest harness for the live screen (`TestSource`, fake
  detector, model and permission) lives in `src/ui/live/test-support/live-env.tsx`, next to the
  tests; it is never imported by app code, so it needs no release-guard entry or stub.
- **A-35 Golden runner uses `selectFace`.** `detectLargestFace` in `ml-kit-detector.ts` was replaced
  by `detectSelectedFace(uri, width, height)`, and both golden-runner branches pick the face with
  `selectFace` (FR-041). With ML Kit's `minFaceSize 0.1` no face narrower than 10% is reported, and
  equal areas are rare, so no golden reference is expected to change; the golden CI lanes confirm it.
- **A-36 Picker hint wording.** The picker button needs an accessibility hint (FR-031); the contract
  lists no string for it, so `picker.hint` = "Opens the list of classifiers" was added (reviewed
  below).
- **A-37 Maestro reads the accessible result.** `live-result` is a single accessible element whose
  label is the accessible text, so on iOS its line elements are hidden from the accessibility tree.
  `live-age.yaml` step 3 therefore reads `live-result` itself and checks it starts with the
  classifier name and contains "Apparent age"; the Jest test checks the label equals "Age. " plus
  the drawn lines (SC-006).
- **A-38 Rate-limited announcements catch up** (convergence, T098). FR-030 limits how often live
  announcements are made; it does not let the settled result or a lost face go unannounced. When
  `AnnouncementGate.offerLive` refuses a change only because of the 5 s limit, the gate keeps it
  pending (the latest one only, never a queue). `pendingDueAtMs()` says when the limit passes and
  `pendingLive(nowMs)` then returns it if it is still the current state and differs from the last
  announced text; any other state offered meanwhile replaces or drops it, and a new session drops
  it. `useAnnouncements` schedules one timer for it, cleared on every state change, on a new
  session and on unmount. Re-offering the same pending state never announces it early.
- **A-39 "Analysis unavailable" replaces the result** (convergence, T097). While `analysisError` is
  set (A-3 or A-24), `LivePipeline` publishes empty `lines` (so `accessibleText` is empty and the
  stale result is neither shown nor read out) and keeps the box tracking the face; `LiveScreen`
  does not render `ResultText` in the `analysis-unavailable` mode. The next successful
  classification restores the result. The averaging window is not cleared by the error, so the
  restored result still averages over the analysis time. The 002 pipeline test that expected the
  last lines to stay under the error contradicted the spec (Edge Cases "Inference fails",
  Clarifications 2026-12-17) and was changed to expect empty lines.
- **A-40 The 100 ms classification throttle is a schedule with 15 ms tolerance** (review finding,
  SC-002). A strict `t >= lastClassifiedAt + 100` check cannot meet SC-002's 8 results a second from
  real frames: with frames 66.7 ms apart (15 fps) it classifies every 133 ms (7.5 a second), and
  with 30 fps frames read from a millisecond clock the third frame lands at 99, 100 or 101 ms, so the
  rate wanders between 7.5 and 10. `ScheduleThrottle` (`packages/core/src/live/throttle.ts`) keeps a
  due time instead: a run is due at once after a reset, and after a run at `t` the next is due at
  `max(due + 100, t + 85)`. Guarantees: consecutive runs at least 85 ms apart; the n-th run at least
  `(n - 1) * 100 - 15` ms after the first, so the long-run rate never exceeds native's 10 a second
  (SC-002 calls 10 "native's cap"; native itself waited 100 ms after each inference finished,
  `FaceClassifierProcessor.nextProcessTime`). We read FR-016's "at most once every 100 ms" as that
  rate cap, with 15 ms (about half a 30 fps frame interval) for frame-timing jitter. The pipeline test
  that expected a frame 99 ms after a run to be only tracked encoded the strict check; it now pins
  the schedule's boundaries (84 ms tracked, 85 ms classified), and new tests check 8 to 10 results a
  second from evenly spaced and jittered 30 fps frames and the guarantees over random call times.
- **A-41 Camera frames: 30 fps, throttled once, stamped with the capture time** (review findings,
  SC-002). Supersedes the 15 fps of §3, A-13 and A-28. The camera delivers up to 30 fps
  (`MAX_CAMERA_FPS = 30`, `DEFAULT_CAMERA_FPS = 30`), so a frame lands near every 100 ms slot of A-40
  and the box can update up to 30 times a second; the pipeline still drops frames while busy
  (FR-015). The frame thread is the only rate gate (`nextCameraFrameDue`, a worklet: a schedule with
  a quarter-interval tolerance, so a 30 fps camera read with a millisecond clock loses no frame and a
  faster camera is thinned to 30). `CameraFrameSource.pushRgba` no longer throttles a second time on
  the JS thread, where `scheduleOnRN` delays made correctly spaced frames look too close and dropped
  them. The worklet passes the capture time and `FrameSourceController.emit` stamps the frame with
  it (still monotonic), so the pipeline's throttle sees camera timing, not JS scheduling. Cost: twice
  the RGBA copies of 15 fps (480x360, about 0.7 MB each) cross to JS; the preview is native and does
  not depend on it (SC-003), and the reference-device check (A-17) measures SC-002 and SC-003. The
  Maestro flows keep `fps: "15"` on the fake source: they check that results appear, not the rate.
  The camera-source tests that pinned 15 fps and the shared throttle were changed with this
  decision, and new tests (`live-camera-view.test.tsx`) prove that late, bunched JS delivery drops
  no frame.
- **A-42 SC-009 offline check** (review finding). SC-009 asks for a check "with the device offline".
  New Maestro flow `live-offline.yaml` turns airplane mode on (Android, `setAirplaneMode`), relaunches
  so the whole session starts offline, waits for the Age result and the box, and turns airplane mode
  off in `onFlowComplete` so later flows are not affected. Maestro cannot take the iOS simulator
  offline, so on iOS the flow runs with the network on; the app Jest test now replaces `fetch`,
  `XMLHttpRequest`, `WebSocket` and `EventSource` with throwing spies and asserts none is used while a
  result is produced. Native-module traffic on iOS is not observed in automation; the
  reference-device run (A-17) is on Android. The flow adds one more iOS driver start-up (A-18).
- **A-43 Android detector takes the frame as a ByteArray** (CI finding). The Expo module's
  `detectFaces` received a `Uint8Array` and read it on Expo's async-function queue, touching the
  Hermes heap off the JS thread; every live flow crashed with SIGSEGV on both Android lanes. A
  `ByteArray` argument is copied out of the typed array on the JS thread by Expo before dispatch, so
  the native side never touches JS objects. The JS API is unchanged.
- **A-44 live-age step 5 repeats the no-face frame** (CI finding). With `loop: "false"` and one
  trailing `synthetic/gradient` frame, the first face frame after a cold relaunch (model load plus
  classification) outlasted the 500 ms frame interval, the gradient frame was dropped (FR-015, no
  queueing) and no-face never appeared. The flow now replays the gradient ten times (5 s); its
  assertions are unchanged.
- **A-45 iOS detector takes the frame as Data** (follow-up to A-43, before the first iOS run). The
  Swift module read the `Uint8Array`'s memory (`rawPointer`) on the async queue, the same pattern
  that crashed Android. A `Data` argument is copied out of the typed array during argument conversion
  on the JS thread (expo-modules-core `DynamicDataType`), so the native side never touches JS memory.
- **A-46 A model-load failure belongs to its classifier** (T100, converge finding). `LivePipeline`
  clears the model error on a classifier change as well as on a retry; the session sets it again if
  the new classifier's models fail to load.
- **A-47 Android minimum raised to API 26** (reference-device finding, 2026-12-17). On the Galaxy
  A54 (arm64 test build, real front camera) no frame reached the pipeline: every
  `Frame.getPixelBuffer()` threw "ArrayBuffer(HardwareBuffer) requires NDK API 26 or above! (minSdk >=
  26)". On Android 9 and later VisionCamera hands CPU-readable RGB frames to JS as HardwareBuffer-backed
  Nitro ArrayBuffers, and Nitro compiles that path only when built for API 26 or higher; the app used
  Expo's default minSdk 24. CI never sees it because every flow uses the fake frame source. The app now
  sets `minSdkVersion: 26` (Android 8.0) through expo-build-properties (`ANDROID_MIN_SDK` in
  app.config.ts). This departs from the constitution's "whatever the chosen Expo SDK supports" because
  a chosen dependency needs more; Android 7.x users keep the native release, and the Play Console
  check before the first release covers how many there are.
- **A-48 Camera frames are converted a 32-bit word at a time** (reference-device finding, 2026-12-17).
  Timing logs in an instrumented A54 build showed `cameraFrameToRgba` taking about 640 ms for each
  480x640 RGBA frame: the worklet runtime interprets JavaScript, and the loop handled every byte with
  destructuring, `??` and a division per pixel. Only about 1.5 frames a second reached the pipeline.
  Four-byte formats are now copied as whole pixels through `Uint32Array` views (BGRA swaps R and B
  with bit operations) with each output column's source column computed once per frame; RGB and
  unaligned rows keep a byte path. A Jest test checks the output byte for byte against the old
  conversion over both four-byte formats, RGB, scaling, mirroring and padded rows. On the A54 the
  conversion now takes 19 ms.
- **A-49 Detection and classification overlap** (T105, after the A54 measurements). With the frame
  conversion fixed, one result took ML Kit detection (94 ms) plus Age inference (57 ms), one after the
  other: about 4.5 results a second against SC-002's 8. ML Kit and TFLite run natively on their own
  threads, so `LivePipeline` now has two stages, each holding at most one frame: the next frame is
  detected while the current face is classified. The result rate is then bounded by the slower stage
  (detection) and the 100 ms schedule instead of their sum. FR-015 is amended to match (no queueing in
  either stage). Lowering the camera rate to 15 fps did not shorten detection (94 ms), so the frame
  thread is not what slows ML Kit.
- **A-50 First-result latency uses clock time** (T104). `LiveMetrics` measured from the first face
  frame's timestamp to the timestamp of the frame whose result was published; the first result
  normally comes from that same frame, so the strip showed 0 ms. The pipeline now records the clock
  time at publication (`now`, default `Date.now`, the clock frame timestamps use).
- **A-51 Detection on a 320 px copy; 40 ms throttle tolerance** (T105, A54 measurements 2026-12-18).
  With A-49 the A54 gave 7.7 box updates and 6.9 results a second: ML Kit took 91 ms on the 360x480
  frame, and a classification could only start when a detection finished. Two changes:
  - `live-detector.ts` hands ML Kit a nearest-neighbour copy whose longest side is 320 px
    (`DETECT_MAX_SIZE`) and scales the boxes back. ML Kit then takes about 33 ms. Classification still
    crops the 360x480 frame, so crops keep native's detail (A-12). The 0.1 minimum face size is a
    ratio, so it is unchanged. Rejected: 320 px frames for everything (crops lose a third of their
    detail).
  - The throttle tolerance rises from 15 to 40 ms. Detections finish about every 70 ms, so with
    15 ms a result always waited two detections (138 ms, 7.2 a second). With 40 ms consecutive
    results are at least 60 ms apart, and the schedule still caps the long-run rate at 10 a second
    (FR-016, amended).
- **A-52 The latest due face is held while classification is busy** (T105). With A-51 alone the A54
  gave 14 box updates but still 7.2 results a second: classification (about 60 ms plus crop and
  publication) was often still busy when the next detection finished, and that face was only
  tracked. The pipeline now keeps the latest due face detected meanwhile in one slot, replaced by
  each newer one, and classifies it as soon as the stage is free. It is never a queue: one frame at
  most, at most one detection old; a reset discards it. FR-015 is amended again.

## Delegated reviews

### User-facing wording (spec Assumptions: "the explanation screen's wording … set in its plan")

Reviewed: the English copy in [contracts/live-screen.md](contracts/live-screen.md) § Strings.

Checked:
- FR-002: the explanation says the camera analyses faces live, on the device, and that images are not
  uploaded or stored; its only action is a neutral "Continue" (no "Allow").
- Platform guidance: no wording imitates the system dialog; the iOS `NSCameraUsageDescription` states
  the purpose and that nothing leaves the device.
- No result is called a measurement (FR-026): the Age line says "Apparent age".
- Messages are plain, without raw errors (Edge Cases), and short enough for 008's expansion
  pseudo-locale.
- Gallery sentences only appear when the Gallery entry point is available (A-14).
- Added during implementation: `picker.hint` "Opens the list of classifiers" (A-36): plain, says
  what the button does, no jargon.

Decision: approved as written. reviewed by claude (delegated by tombarreras), 2026-12-17.

### Fixtures

No new fixture is selected by this feature (A-16), so there is no fixture approval to record.

## Validation log

Implementation iteration 1, 2026-12-17.

Local (Windows host, no device):
- `npm run verify:fast`: pass (typecheck, lint, core-boundary, unit, release-guard listing the four
  new surfaces, golden-preflight); `secrets` not run (gitleaks is not installed on this host; CI runs
  it).
- `npm test -- -t "reset"`: one passing test per `ResetReason` (`reset classifier-changed`,
  `reset no-face`, `reset lens-switched`, `reset camera-restarted`, `reset analysis-time-changed`,
  `reset retry`), SC-005.
- Quickstart §3: every scenario row maps to a passing Jest test or to a Maestro flow step
  (`live-age`, `live-permission`, `live-controls`); the resume-after-settings row is covered by
  `src/ui/live/permission-screens.test.tsx`.

Reference device (A-17), 2026-12-17: Samsung Galaxy A54 (SM-A546U1), arm64 test build of 8f19f3c plus
the A-47 and A-48 fixes, real back camera pointed at a face photo on a monitor, 'Fast and accurate'
mode, Age classifier. Median per-frame times from timing logs (about 130 samples over 30 s):

| Step | Before A-47/A-48 | After |
|------|------------------|-------|
| Frames reaching JS | none (minSdk 24: every frame threw) | about 24 a second |
| `cameraFrameToRgba` (480x640 to 360x480) | about 640 ms (measured with A-47 only) | 19 ms |
| ML Kit detection (inside the Kotlin module) | 95 ms | 94 ms |
| AgeModel5 inference | 54 ms | 57 ms |
| Results a second (diagnostics strip) | 1.5 to 2.0 | about 4.2 to 4.5 |

Detection plus classification run one after the other, so one result takes about 150 ms of the
required 125. A 15 fps camera changed nothing (detection 94 ms), so CPU contention from conversion
is not the cause. The diagnostics strip showed a first-result time of 0 ms, which cannot be right.
Until T104 and T105 land:
- SC-001: not measured (the 0 ms reading is suspect, T104). The result was on screen within the
  first seconds.
- SC-002: **not met** on the A54: about 4.5 results a second and box updates no faster (both wait
  for detection). T105 overlaps detection of the next frame with classification of the current one.

Reference device, 2026-12-18 (T104, T105): same A54, arm64 test build of 4034751 plus each change
below, real back camera pointed at a face photo on a monitor, Age classifier, 30 s per run. Rates
are timing-log samples over the run; "strip" is the diagnostics strip at the end.

| Build | ML Kit (native) | Box updates/s | AgeModel5 | Results/s | First result (strip) |
|-------|-----------------|---------------|------------|-----------|----------------------|
| A-49 (two stages) | 91 ms | 7.7 | 59 ms | 6.9 (strip 8.0) | 249 ms |
| A-49 + 320 px frames everywhere (experiment, rejected) | 33 ms | 14.5 | 54 ms | 7.3 (strip 7.5) | 197 ms |
| A-51 (320 px detection copy, 40 ms tolerance) | 35 ms | 14.0 | 60 ms | 7.2 | not read |
| A-51 + A-52 (held face) | 33 ms | 13.1 | 54 ms | **8.7** (strip 8.5) | **163 ms** |

With A-51 and A-52: median gap between results 102 ms (p90 147 ms), frame conversion 24 ms, no crash.
- SC-001 (first result within 1 s): **met**, 163 ms (A-50 clock time; 249 ms and 197 ms in the
  earlier builds).
- SC-002 (at least 8 results/s and 10 box updates/s): **met**, 8.7 results and 13.1 box updates a
  second.

CI note (run 50171900731, 4034751): `e2e-android-16kb` failed `live-age` once (first result after
2.6 s, past the 5 s step's remaining time; then an ML Kit SIGSEGV on its `MLHandler` thread after a
rotation) and passed on a rerun with no retry. Detection ran about 12 times a second there against
about once a second before A-49. Watch for a repeat.

Still to do on the reference device:
- SC-001 and SC-002: measured 2026-12-18, both met (table above).
- SC-003 (60 s without a visible stall): not measured.
- SC-004 (live preview within 2 s after granting in Settings): not measured.
- SC-007 (box back on the face within 1 s after rotation): not measured.
- SC-009 (results with the device offline): not yet run on a device; `live-offline.yaml` (A-42) runs
  it on the Android emulator in `e2e-android` with airplane mode on. On iOS only the Jest transport
  check covers it.

CI (T093): the branch is pushed and the draft pull request opened by the pipeline's PR and CI
stages, not by this implementation step. Pending: `build-android`, `build-ios`, `native-16kb`
(FR-037), `golden-android` and `golden-ios` (no reference change, FR-041), `e2e-android` and
`e2e-ios` (all seven flows, SC-010, SC-001 CI bound, SC-009 on Android), `e2e-android-16kb` (`smoke` and `live-age`,
SC-008).
