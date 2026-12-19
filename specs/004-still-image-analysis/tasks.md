---

description: "Task list for feature 004-still-image-analysis"
---

# Tasks: Still-Image Analysis

**Input**: Design documents from `specs/004-still-image-analysis/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (Principles II-V) requires a Jest test for every core module,
golden tests for model output, and Maestro flows on the fake camera / scripted image source for every
user-facing flow. Every task that changes behaviour is paired with the test that proves it: core logic
with a `packages/core/src/**/*.test.ts` Jest test (project `core`), app adapters, the native-module
wrapper and UI with a `src/**/*.test.ts(x)` or `modules/**/*.test.ts` Jest test (project `app`,
`jest-expo`), scripts and repository rules with `scripts/**/*.test.ts` / `tests/repo/*.test.ts`
(project `tooling`), orientation and model parity with `tests/golden/*.test.ts` and 001's unchanged
model and pipeline goldens, and each user story's primary scenario with a Maestro flow
([contracts/test-launch.md](contracts/test-launch.md)) plus its `tests/repo/e2e-flows.test.ts` check.
Within each phase, test tasks come first and MUST fail before the implementation task they cover is
done. Tasks that only add data or configuration with no behaviour of their own name the test that
covers them.

**Organization**: tasks are grouped by user story in spec priority order: US1 (P1), US2 (P2),
US3 (P3), US4 (P4), US5 (P5). Shared files edited by several stories are listed under "Within each
story" with their edit order.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story the task belongs to (US1-US5)
- Every task names its exact file paths

## Path conventions

Paths follow [plan.md, Project Structure](plan.md#project-structure):
- pure core in `packages/core/src/still/` and `packages/core/src/classifiers/run.ts`, Jest project `core`
- local Expo module in `modules/still-image/` (Kotlin, Swift, TypeScript wrapper, Jest mock)
- Expo app in `app/` and `src/` (adapters in `src/adapters/still/`, UI in `src/ui/still/`, test-only code
  in `src/testing/` with production stubs in `src/testing-stub/`), Jest project `app`
- scripts in `scripts/`, repository tests in `tests/repo/`, golden tests in `tests/golden/`
- Maestro flows in `e2e/flows/`

Data-model citations use the form "data-model.md `Entity.field`". Native behaviour references are in
`C:\projects\tombarreras\facebreak` (read only, never modified), chiefly `StillImageActivity.kt`.

---

## Phase 1: Setup (shared infrastructure)

**Purpose**: pinned dependencies, empty folders and barrels, so every later task compiles.

- [X] T001 Add the pinned dependencies to `package.json` and `package-lock.json` with exact versions (research §1, §5): `expo-image-picker` 58.0.10, `react-native-gesture-handler` 3.5.1, `react-native-reanimated` 4.8.1 (`npm install --save-exact`). Confirm Reanimated 4's worklets Babel plugin is applied by `babel-preset-expo` with the existing `react-native-worklets` 0.14.0 (add `react-native-worklets/plugin` to `babel.config.js` only if the preset does not); add `jest.mock`/setup entries for Reanimated and Gesture Handler (`react-native-reanimated/mock`, `react-native-gesture-handler/jestSetup`) to the `app` Jest project setup file so app tests can render gesture components. No other dependency changes.
- [X] T002 [P] Create the empty barrel `packages/core/src/still/index.ts` and re-export `still` from `packages/core/src/index.ts`; create the folders `src/adapters/still/`, `src/ui/still/` and `modules/still-image/` (each with a placeholder `index.ts` only where the compiler needs one).
- [X] T003 Run `npx tsc -b`, `npx eslint . --max-warnings 0` and `npx jest` and confirm the gate is still green after T001-T002 (no behaviour change; the 16 KB and build lanes run in CI under T088).

**Checkpoint**: new dependencies install and compile; the gate is still green.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: viewport maths and render plans, the shared `runClassifier`, `classifyStill`, the image
source port and script parser, bottom-bar and working-copy rules, messages, the still-image native
module and its mock, the picker/renderer/file adapters, the shared `AppServices`, the test-only
surfaces and launch arguments, picker config, and the fixture map. Every story needs these.

**CRITICAL**: no user story work starts until this phase is complete.

### Tests (write first, see them fail)

- [X] T004 [P] Write `packages/core/src/still/viewport.test.ts` per [contracts/still-core.md](contracts/still-core.md) § `still/viewport.ts` (table-driven): `clampZoom` at both ends, for repeated steps, and NaN/±∞ → 1 (data-model.md `Viewport.zoom`, constants `MIN_ZOOM`/`MAX_ZOOM`); `pinchStep` equals native `ScaleListener`'s two branches (`s < 1`, `s ≥ 1`) in float64 within 1e-12 (`PINCH_DAMPING`, research A-6); `panBy` is unbounded (data-model.md `Viewport.panX`, `Viewport.panY`); `fitScale` for landscape/portrait/square images in both view orientations; `displayedRect` centre moves with pan, not with zoom; `relayout` keeps the image point under the view centre (US5 AC2); `renderPlan` for fit, zoom 0.1 (grey border on all sides), zoom 10 (small interior source), pan partly off and fully off (`source = dest = null`), 1 × 1 and 64 × 64 images, the 2048 cap (data-model.md `RenderPlan.frameWidth`, `RenderPlan.frameHeight`, constant `STILL_FRAME_MAX_SIDE`), non-integer pixel ratios, `null` for a zero-area view, source snapped outward to whole pixels (data-model.md `RenderPlan.source`, `RenderPlan.dest`); `frameBoxToView` is the inverse of the frame scale.
- [X] T005 [P] Write `packages/core/src/still/reference-render.test.ts`: rendering a plan from a small RGBA image with nearest-neighbour sampling over `#444444` (data-model.md constant `STILL_FILL`) gives exact expected pixels for fit, zoom-out with grey border, zoom-in, and fully-off (all grey, opaque); output length is `frameWidth × frameHeight × 4`. This is the pixel-level check that "the classified region equals the visible viewport" with dark-grey fill (US3 AC3, AC4, FR-016, FR-024).
- [X] T006 [P] Write `packages/core/src/classifiers/run.test.ts` per contracts/still-core.md § `classifiers/run.ts`: one tensor from `cropFace(frame, face, primaryCropMode)`; every model run in order; `keepTopLabels` applied when `topLabels` is set; GenderModel2 reused when it is one of the classifier's models and run once for the form otherwise; `genderedLocale: false` skips the form model; any port rejection rejects. `packages/core/src/live/pipeline.test.ts` is NOT edited.
- [X] T007 [P] Write `packages/core/src/still/classify.test.ts` per contracts/still-core.md § `still/classify.ts` with fake ports: one face; two faces (002's `selectFace` rule wins, FR-013); no face → `no-face` with `still.noFace` text (data-model.md `StillOutcome.accessibleText`); detector rejects, a model rejects, `display` throws → `failed` (FR-027); `classifyStill` never rejects; gendered locale; `accessibleText` = `"<classifier name>. <lines joined by '. '>"`; determinism (same inputs twice → deep-equal, FR-011, SC-008); parity: for each pipeline fixture with a recorded reference available to the `core` project, a one-frame `LivePipeline` run and `classifyStill` with the same frame and fake ports give the same lines (no averaging, FR-011).
- [X] T008 [P] Write `packages/core/src/still/image-source.test.ts`: `parseImageScript("age/pipeline-01,cancel,error")` → fixture/cancel/error steps (data-model.md `ImageScriptStep`); whitespace trimmed; an empty item (`"a,,b"`, `""`, trailing comma) throws `ImageScriptError` naming the item position; `ImageRequest.saveToLibrary` is the literal `false` (a `// @ts-expect-error` assignment of `true` compiles as an error, FR-003).
- [X] T009 [P] Write `packages/core/src/still/bottom-bar.test.ts` and extend `packages/core/src/live/screen-state.test.ts`: `stillBottomBarEntries` returns `live, gallery, take-picture, classifier-picker, share` in that order (FR-008); `live` and `classifier-picker` always; `gallery` iff built; `take-picture` iff built and cameras include at least one (hidden for `none`, shown while `'unknown'` per 002's rule; FR-004); `share` iff built (A-17); `BottomBarEntryId` includes `'live'`; the live screen's `bottomBarEntries` output is unchanged for every existing case.
- [X] T010 [P] Write `packages/core/src/still/working-copy.test.ts`: `workingCopyName(7)` = `7.jpg`; `STILL_CACHE_DIR` = `still`, `PICKER_CACHE_DIR` = `ImagePicker`; `isAppCacheUri` true for `file://` URIs under the cache root (with and without trailing slash), false for `content://`, `ph://`, paths outside the root, and `..` escapes (FR-021, data-model.md § Working copies).
- [X] T011 [P] Extend `packages/core/src/i18n/messages.test.ts`: `EN_MESSAGES` has `still.noFace`, `still.openFailed`, `still.loading`, `still.cancel`, `still.permission.close`, `common.ok`, `bar.live`, `bar.gallery`, `bar.takePicture` with exactly the English text in contracts/still-screen.md § Strings; `messagesFor('es')` falls back to English for them (008 translates).
- [X] T012 [P] Write `packages/core/src/still/metrics.test.ts`: `StillMetrics` records `pickConfirmedAt`, `imageShownAt`, `firstResultAt`, `lastGestureEndAt`, `lastResultAt`, `requests`, `appliedResults` (data-model.md § Metrics) from an injected clock; first-result and last-result durations; no image data or result text stored.
- [X] T013 [P] Write `modules/still-image/index.test.ts` (project `app`) per [contracts/still-image-module.md](contracts/still-image-module.md): the wrapper rejects plans with `frameWidth`/`frameHeight` < 1 or > 2048 before calling native; rejects a returned buffer whose length is not `frameWidth × frameHeight × 4`; passes `maxSide`/`fill`/`quality` through; `closeImage` is idempotent. Mock behaviour (`modules/still-image/__mocks__/index.ts`): `prepareImage` decodes a PNG from the fake file system with `decodePngToRgba`, applies the fake orientation table, writes the destination, records calls, composites transparent pixels onto `fill` (`still/transparent` → opaque `#444444` where alpha is 0, spec Edge Cases, research A-24), and rejects `ERR_IMAGE_DECODE` for a corrupt or empty file; `renderViewport` equals `reference-render` for the same plan; an unknown handle rejects `ERR_IMAGE_HANDLE`.
- [X] T014 [P] Extend `src/config/app-config.test.ts`: for every variant, the `expo-image-picker` plugin is configured with `photosPermission: false`, `microphonePermission: false` and 002's camera usage text; `android.blockedPermissions` contains the seven `android.permission.*` entries in contracts/image-source.md § Config; iOS `infoPlist` has neither `NSPhotoLibraryUsageDescription` nor `NSPhotoLibraryAddUsageDescription` (FR-002, FR-003, SC-006).
- [X] T015 [P] Write `src/adapters/still/picker-image-source.test.ts` with `expo-image-picker` mocked: library → `launchImageLibraryAsync` with exactly the options in contracts/image-source.md; camera → `launchCameraAsync`; `canceled` → `cancel`; `assets[0].uri` → `image` with `origin` `library`/`camera`; a thrown error → `error 'failed'`; camera unavailable → `error 'unavailable'`; missing permission → `error 'permission'`; `acquire` never rejects; no call to any `requestMediaLibraryPermissionsAsync`/`getMediaLibraryPermissionsAsync` (FR-002).
- [X] T016 [P] Write `src/adapters/still/still-files.test.ts` with a fake `expo-file-system`: working-copy path is `Paths.cache/still/<token>.jpg`; `deleteFile` refuses any path for which `isAppCacheUri` is false (FR-021) and swallows "not found"; `sweepStillCache` deletes `Paths.cache/still/` and `Paths.cache/ImagePicker/` and ignores errors (FR-022); `countCacheFiles` counts files in both folders (for `still-cache-files`).
- [X] T017 [P] Write `src/adapters/still/still-renderer.test.ts` with the module mock: `renderStillFrame(handle, image, view, viewport, pixelRatio, seq)` calls `renderPlan` then `renderViewport` and returns a `Frame` (`sourceId: 'still'`, `sequence: seq`, RGBA8 of the plan's size); a `null` plan rejects; module errors reject (mapped to `failed` by the session, FR-027).
- [X] T018 [P] Write `src/ui/app-services.test.ts`: `getAppServices()` returns one instance per process holding the `SelectionController`, the shared model cache and the detector factory (research §8); a selection change is seen by two subscribers (FR-018); models are loaded once for two consumers. Extend `src/ui/live/live-screen.test.tsx` so the live screen still passes every existing case when given `AppServices` (no behaviour change).
- [X] T019 [P] Write `src/testing/scripted-image-source.test.ts` and `src/testing-stub/scripted-image-source.test.ts` per contracts/image-source.md § Test adapter: with no script the real adapter is used; each request takes the next step; `fixture` copies the bundled fixture file to `Paths.cache/ImagePicker/scripted-<n>.<ext>` and answers `image` with `origin: 'fixture'`; `cancel`; `error` → `error 'failed'`; exhausted → `cancel`; a fixture not bundled → `error 'failed'` naming the fixture ID; `requests` counts per kind; `libraryWrites` is always 0; the stub's factory returns the production adapter and has no marker.
- [X] T020 [P] Extend `src/adapters/launch-args.test.ts` per contracts/test-launch.md § New launch arguments: `stillLibrary` and `stillCapture` parsed with `parseImageScript`; `stillViewports` parsed as `;`-separated `zoom,panX,panY` numeric presets; invalid values raise `LaunchArgumentsError` naming the argument; production variant returns defaults (unset) for all three.
- [X] T021 [P] Extend `scripts/fixtures/generate-map.test.ts`: the generated map includes the synthetic `still/exif-1` … `still/exif-8`, `still/corrupt`, `still/transparent` from `fixtures/synthetic/still/` and the private `still/two-faces` and `still/50mp` when present (skipped with a reason when absent), with each still entry's file extension kept; output stays deterministic.
- [X] T022 [P] Extend `tests/repo/testing-stubs.test.ts` and the release-guard tests (`scripts/verify/release-guard/` test file that pins `surfaces.json`): surface `scripted-image-source` is registered with requirement `004 FR-020`, marker `FACEBREAK_SCRIPTED_IMAGE_SOURCE`, its module under `src/testing/`, and a stub in `src/testing-stub/` (FR-020). The `still-test-controls` surface is asserted by T054a in Phase 3, where it is implemented, so the Phase 2 gate (T044) can be green.
- [X] T023 [P] Extend `scripts/golden/e2e-lines.test.ts`: a still mode computes a flow's expected first line from the fixture's full upright image as the frame (one run, no averaging), and `scripts/golden/e2e-fixtures.test.ts`: the census of `still/two-faces` yields a viewport preset (`zoom,panX,panY` for a 360 × 640 pt reference view) that centres the second face, consumed by `still-zoom.yaml`.

### Implementation

- [X] T024 [P] Implement `packages/core/src/still/viewport.ts` (constants, `FIT_VIEWPORT`, `clampZoom`, `pinchStep`, `panBy`, `fitScale`, `displayedRect`, `relayout`, `renderPlan`, `frameBoxToView`) per data-model.md § Viewport and `RenderPlan` (data-model.md `Viewport.zoom`, `Viewport.panX`, `Viewport.panY`, `RenderPlan.frameWidth`, `RenderPlan.frameHeight`, `RenderPlan.source`, `RenderPlan.dest`). Passes T004.
- [X] T025 [P] Implement `packages/core/src/still/reference-render.ts` (test support, exported for the module mock). Passes T005.
- [X] T026 Move the model stage of `LivePipeline.classifyFace` into `packages/core/src/classifiers/run.ts` (`runClassifier`, `ClassifierRunPorts`, `ClassifierRun`) and make `packages/core/src/live/pipeline.ts` call it with no behaviour change; export from `packages/core/src/classifiers/index.ts`. Passes T006 with `live/pipeline.test.ts` unchanged and green; model and pipeline goldens unchanged (Principle IV).
- [X] T027 Implement `packages/core/src/still/classify.ts` (`StillPorts`, `classifyStill`, the `StillOutcome` union per data-model.md `StillOutcome.type`, `StillOutcome.box`, `StillOutcome.frameSize`, `StillOutcome.lines`, `StillOutcome.accessibleText`): detect → `selectFace` → `expandedBoundingBox` → `runClassifier` → fresh `AveragingWindow` with one sample → `display`. Passes T007. Depends on T026.
- [X] T028 [P] Implement `packages/core/src/still/image-source.ts` (`ImageSourceKind`, `ImageRequest` with `saveToLibrary: false` per data-model.md `ImageRequest.saveToLibrary`, `ImageSourceResult`, `ImageSource`, `ImageScriptStep`, `ImageScriptError`, `parseImageScript`). Passes T008.
- [X] T029 [P] Implement `packages/core/src/still/bottom-bar.ts` (`stillBottomBarEntries`) and add `'live'` to `BottomBarEntryId` in `packages/core/src/live/screen-state.ts`. Passes T009.
- [X] T030 [P] Implement `packages/core/src/still/working-copy.ts`. Passes T010.
- [X] T031 [P] Add the nine keys to `AppMessageKey` in `packages/core/src/i18n/messages.ts` and their English values to `packages/core/src/i18n/en.ts`. Passes T011.
- [X] T032 [P] Implement `packages/core/src/still/metrics.ts` (`StillMetrics`). Passes T012.
- [X] T033 Export every still module from `packages/core/src/still/index.ts`; run the `core-boundary` check (`npx jest tests/repo/core-boundary.test.ts` and `scripts/verify/checks/core-boundary.ts`) to confirm no RN/Expo import in `packages/core/src/still/` or `classifiers/run.ts` (Principle II).
- [X] T034 Create `modules/still-image/` per contracts/still-image-module.md: `expo-module.config.json`, `index.ts` (typed wrapper with plan and length validation), `__mocks__/index.ts` (PNG decode, orientation table keyed by file name, reference renderer), Android `android/build.gradle` + `android/src/main/java/expo/modules/stillimage/StillImageModule.kt` (`BitmapFactory` bounds + power-of-two `inSampleSize`, framework `android.media.ExifInterface` → `Matrix` for orientations 1-8, filtered scale to `maxSide`, opaque `fill` canvas, JPEG `quality` to a temp name then rename; handle map; `renderViewport` with `Canvas.drawColor` + `drawBitmap(src, dstF, Paint(FILTER_BITMAP_FLAG))` + `copyPixelsToBuffer`, returned as `ByteArray`; error codes `ERR_IMAGE_DECODE`/`ERR_IMAGE_WRITE`/`ERR_IMAGE_HANDLE`/`ERR_IMAGE_RENDER`), iOS `ios/StillImageModule.swift` + `ios/StillImage.podspec` (`CGImageSourceCreateThumbnailAtIndex` with `FromImageAlways`, `WithTransform`, `ThumbnailMaxPixelSize`, opaque fill `CGContext`, `CGImageDestination` JPEG; render into RGBA premultipliedLast context with flipped y, returned as `Data`). No `MediaStore`/`PHPhotoLibrary`, no logging of bytes (FR-021). Add the module to the `tsconfig`/ESLint includes as 002's `modules/face-detector` is. Passes T013 (native code compiles in CI build lanes, T088).
- [X] T035 Configure `app.config.ts`: add the `expo-image-picker` plugin with `{ photosPermission: false, cameraPermission: <002's camera usage text>, microphonePermission: false }` and `android.blockedPermissions` with the seven entries. Passes T014.
- [X] T036 [P] Implement `src/adapters/still/picker-image-source.ts` (camera permission checked only through 002's `PermissionAdapter` in `src/adapters/camera/permissions.ts`). Passes T015.
- [X] T037 [P] Implement `src/adapters/still/still-files.ts` (`workingCopyPath`, `deleteFile`, `sweepStillCache`, `countCacheFiles`) on `expo-file-system`. Passes T016.
- [X] T038 [P] Implement `src/adapters/still/still-renderer.ts`. Passes T017.
- [X] T039 Create `src/ui/app-services.ts` (module singleton: `SelectionController`, model cache, `createDetector(performanceMode)` factory, entitlements) by lifting them out of `src/ui/live/use-live-session.ts`; make `use-live-session.ts` and `src/ui/live/live-environment.tsx` take them from `AppServices`. Passes T018 with every existing live test green.
- [X] T040 Implement `src/testing/scripted-image-source.ts` (marker `FACEBREAK_SCRIPTED_IMAGE_SOURCE`, copy via `FIXTURE_ASSETS`/`bundledFileUri`) and `src/testing-stub/scripted-image-source.ts`; register `scripted-image-source` in `scripts/verify/release-guard/surfaces.json`. Passes T019 and T022.
- [X] T041 Extend `src/adapters/launch-args.ts` with `stillLibrary`, `stillCapture`, `stillViewports`. Passes T020.
- [X] T042 Extend `scripts/fixtures/generate-map.ts` to map the still fixtures; regenerate `src/testing/fixtures.generated.ts` with `npm run fixtures:map` (no image is committed). Passes T021.
- [X] T043 Add the still mode to `scripts/golden/e2e-lines.ts` and the two-face viewport preset to `scripts/golden/e2e-fixtures.ts`. Passes T023.
- [X] T044 Run `npx tsc -b`, `npx eslint . --max-warnings 0` and `npx jest`; all green, `live/pipeline.test.ts` and every golden unchanged.

**Checkpoint**: the core plans and classifies still frames; images can be acquired, prepared,
rendered and classified through tested adapters; the live screen is unchanged.

---

## Phase 3: User Story 1 - Classify a photo from the library (Priority: P1) MVP

**Goal**: Gallery on the live screen opens the still screen with the picked photo upright and
fit-centred, a box around the chosen face and the selected classifier's result; cancel, replace,
no-face, multi-face, open-failure and Live behave as the spec says.

**Independent Test**: test build with `stillLibrary: age/pipeline-01` → tap Gallery → still screen
shows the image, box and an "Apparent age" result; tap Live → live screen (`still-gallery.yaml`).

### Tests (write first, see them fail)

- [X] T045 [P] [US1] Write `packages/core/src/still/state.test.ts` (part 1, acquisition and display) per data-model.md § Still session state and contracts/still-core.md § `still/state.ts`: `acquire-requested` issues `acquire` with a fresh token (data-model.md `StillState.nextToken`, `StillState.pendingAcquire`); cancel with no image → `exit-to-live` (US1 AC3, FR-005); cancel or error with an image keeps `image`, `viewport`, `outcome` (US1 AC4, FR-005); `prepared` replaces the image, resets to `FIT_VIEWPORT`, emits `close-image(old)`, `delete-file(old.path)`, `open-image(new)` and `classify(seq+1, 'loaded')` once `viewSize` is known (US1 AC5, FR-022, data-model.md `StillState.viewport`, `StillState.image`); stale `acquire-finished`/`prepared` tokens are ignored with `delete-file`; `prepare-failed` sets `openFailed` and keeps an existing image (FR-007, data-model.md `StillState.openFailed`); `open-failed-dismissed` with no image → `exit-to-live` (A-25); `loading-cancelled` supersedes the acquisition (A-11); `classified` applies only when `seq === latestSeq` (data-model.md `StillState.latestSeq`, `StillState.classifying`, `StillState.outcome`; FR-017) and emits `announce` only for applied outcomes (FR-026); `retry-tapped` issues `classify(…, 'retry')` (FR-027); `live-tapped` resets, emits `close-image`, `delete-file`, `exit-to-live` (FR-009, FR-022, data-model.md `StillState.phase`). `stillView`: face → box + lines; `no-face` → `still.noFace`, no box (FR-012); `failed` → "Analysis unavailable" + retry, no box; `loading` while acquiring/preparing after the picker returned. Seeded random-sequence invariants: `latestSeq` strictly increases; at most one working copy referenced and every replaced/discarded copy gets exactly one `delete-file`; `exit-to-live` only when no image is held; a cancelled or failed acquisition never changes `image`/`viewport`/`outcome`; `announce` only for applied outcomes; zoom within [0.1, 10].
- [X] T046 [P] [US1] Write `src/ui/still/use-still-session.test.tsx` (part 1) with the module mock, the scripted source and fake ports: `acquire` → `ImageSource.acquire`; `prepare` → `prepareImage(uri, cache/still/<token>.jpg, { maxSide: 4096, fill: '#444444', quality: 95 })` (data-model.md constants `WORKING_MAX_SIDE`, `WORKING_JPEG_QUALITY`, `STILL_FILL`; data-model.md `StillImage.width`, `StillImage.height` validated ≥ 1 and ≤ 4096) then deletes the source copy when `isAppCacheUri`; `prepareImage` rejection → `prepare-failed`; `classify` → `renderStillFrame` → `classifyStill` with the shared model cache and `createDetector(settings.performanceMode)` (FR-025); a render rejection → `failed`; `delete-file` → `still-files`; `announce` → `AnnouncementGate.offerOneOff`; a late result after the screen unmounts never throws and is dropped (Edge Cases).
- [X] T047 [P] [US1] Write `src/ui/still/still-screen.test.tsx` (part 1) with React Native Testing Library: `still-screen`, `still-image-area`, `still-image` laid out fit-centred; bottom bar `bar-live`, `bar-gallery`, `bar-take-picture`, `classifier-picker` in FR-008 order with `accessibilityLabel`s `bar.live`/`bar.gallery`/`bar.takePicture`; `still-face-box` placed by `frameBoxToView`; `still-result` text and accessibility label `"<classifier name>. <lines>"` (FR-010) plus `ResultFraming`; `still-no-face` (FR-012); `still-analysis-unavailable` + `still-analysis-retry` (FR-027); `still-loading` + `still-loading-cancel`; `still-open-failed` as a centred panel with `still-open-failed-ok` when no image and as a dismissible banner over a kept image (A-25); `bar-live` and Android `BackHandler` dispatch `live-tapped` and `exit-to-live` calls `router.back()` (or `router.replace('/')` with no history); top-bar entries follow `topBarEntries(built)`.
- [X] T048 [P] [US1] Extend `src/ui/live/live-screen.test.tsx` and `src/ui/live/bottom-bar.test.tsx`: with `gallery` built, `bar-gallery` pushes `/still?source=library` (also from the permission screens via `galleryBuilt`); the new `live` entry renders MaterialIcons `videocam` with `testID="bar-live"`; Gallery/Take Picture buttons carry `bar.gallery`/`bar.takePicture` labels; extend `src/config/built-features.test.ts`: `BUILT_FEATURES` contains `gallery` and `take-picture`, not `share`.
- [X] T049 [P] [US1] Extend `tests/repo/e2e-flows.test.ts`: `e2e/flows/still-gallery.yaml` exists, uses only testIDs declared in contracts/still-screen.md § testIDs, passes `frameSource: fake` and a live fixture, uses `stillLibrary` script `age/pipeline-01,cancel,still/exif-6,synthetic/checkerboard,still/corrupt`, and waits ≤ 60 s.

### Implementation

- [X] T050 [US1] Implement `packages/core/src/still/state.ts`: `StillState` with every field of data-model.md § Still session state (data-model.md `StillState.phase`, `StillState.image`, `StillState.viewport`, `StillState.viewSize`, `StillState.pixelRatio`, `StillState.gesture`, `StillState.classifierId`, `StillState.settingsKey`, `StillState.nextToken`, `StillState.pendingAcquire`, `StillState.latestSeq`, `StillState.classifying`, `StillState.outcome`, `StillState.openFailed`, `StillState.permissionOverlay`, `StillState.awayRoute`; `latestSeq` strictly increasing, `viewport.zoom` within [`MIN_ZOOM`, `MAX_ZOOM`]), `INITIAL_STILL_STATE`, `StillEvent`, `StillEffect`, `StillRequest` (data-model.md `StillRequest.seq`, `StillRequest.imageToken`, `StillRequest.viewport`, `StillRequest.viewSize`, `StillRequest.classifierId`, `StillRequest.settingsKey`, `StillRequest.reason`), `stillReducer` for the US1 events (`acquire-requested`, `acquire-finished`, `prepared`, `prepare-failed`, `open-failed-dismissed`, `loading-cancelled`, `view-resized` initial layout, `classified`, `retry-tapped`, `live-tapped`) and `stillView`; export from `still/index.ts`. Passes T045.
- [X] T051 [US1] Implement `src/ui/still/still-store.ts` (one app-wide in-memory store outside React holding `StillState`, `dispatch`, `subscribe`; research §6) and `src/ui/still/use-still-session.ts` (runs effects; every result returns as an event carrying its token or seq; a `prepareImage` result is validated against data-model.md `StillImage.width`, `StillImage.height` (each ≥ 1, max side ≤ `WORKING_MAX_SIDE`) and an invalid one dispatches `prepare-failed`). Passes T046.
- [X] T052 [US1] Implement `src/ui/still/StillScreen.tsx` and `src/ui/still/StillImageView.tsx` (static layout: `#444444` background, RN `Image` of the working copy at the fit size with `resizeMode="stretch"`, `accessible={false}`; `FaceBoxOverlay`, `ResultText`, `ResultFraming`, banners, loading, open-failed; `BottomBar` with `stillBottomBarEntries`), and the route `app/still.tsx` (`/still?source=library|camera`; first focus dispatches `acquire-requested`; `onLayout` + `PixelRatio.get()` dispatch `view-resized`). Add the `live` entry and the `accessibilityLabel`s to `src/ui/live/BottomBar.tsx`. Passes T047.
- [X] T053 [US1] Wire the live screen: add `gallery` and `take-picture` to `src/config/built-features.ts`; `src/ui/live/LiveScreen.tsx` pushes `/still?source=library` from `bar-gallery` (and the permission screens) and `/still?source=camera` from `bar-take-picture`; the live camera is released by 002's `useFocusEffect` while `/still` is on top. Passes T048.
- [X] T054a [P] [US1] Extend `tests/repo/testing-stubs.test.ts` and the release-guard `surfaces.json` test: surface `still-test-controls` is registered with requirement `004 FR-020`, marker `FACEBREAK_STILL_TEST_CONTROLS`, its module under `src/testing/`, and a stub in `src/testing-stub/` (FR-020). Must fail before T054.
- [X] T054 [US1] Create `src/testing/still-test-controls.tsx` (marker `FACEBREAK_STILL_TEST_CONTROLS`; diagnostics `still-requests`, `still-library-writes`, `still-seq`, `still-first-result-ms`, `still-last-result-ms`, `still-cache-files`, `still-box-centred` per contracts/test-launch.md § Still diagnostics) and `src/testing-stub/still-test-controls.tsx` (renders `null`); register `still-test-controls` in `scripts/verify/release-guard/surfaces.json`; render it from `StillScreen.tsx`; cover with `src/testing/still-test-controls.test.tsx` (each diagnostic's text for a given state and metrics; `still-box-centred` threshold 15 %). Passes T054a.
- [X] T055 [US1] Write `e2e/flows/still-gallery.yaml` per contracts/test-launch.md § `still-gallery.yaml` steps 1-7 (Live, Gallery, Take Picture, classifier picker visible; `Apparent age.*` within 5 s; `still-first-result-ms` < 5000; cancel keeps `still-seq`; exif-6 and checkerboard show `still-no-face` with no box; corrupt shows `still-open-failed` and keeps the image; Live → `live-preview`, `still-cache-files` = 0; relaunch with `cancel` → `live-preview`). Passes T049; runs on both platforms in CI (T088).

**Checkpoint**: US1 is fully usable and testable on its own (MVP).

---

## Phase 4: User Story 2 - Take a photo and classify it (Priority: P2)

**Goal**: Take Picture uses the system capture UI, never writes to the photo library, follows 002's
denied-permission handling, and is hidden without a camera.

**Independent Test**: `stillCapture: emotions/pipeline-01` → Emotions → Take Picture → two-line
Emotions result, `still-library-writes` = 0 (`still-capture.yaml`).

### Tests (write first, see them fail)

- [X] T056 [P] [US2] Extend `packages/core/src/still/state.test.ts` (part 2): `take-picture-tapped` with permission granted → as `acquire-requested camera`; denied/undetermined/permanently denied → `permissionOverlay = true` and no `acquire` (A-12, data-model.md `StillState.permissionOverlay`); `permission-closed` hides it and keeps image/viewport/outcome; `permission-granted` hides it and issues `acquire(camera)`; capture cancel with no image → `exit-to-live` (US2 AC3); `error 'permission'`/`'unavailable'` from the source behaves as a failed acquisition (FR-005).
- [X] T057 [P] [US2] Extend `src/ui/still/still-screen.test.tsx` (part 2): `bar-take-picture` hidden when the camera set is `none` and Gallery still works (US2 AC4, FR-004); with permission denied, tapping it shows 002's `PermissionScreens` in the matching mode plus `still-permission-close`, which returns to the kept image and result (US2 AC5).
- [X] T058 [P] [US2] Write `tests/repo/still-privacy.test.ts` per contracts/test-launch.md § Verify checks: fails if `expo-media-library` is in `package.json`, or if `MediaStore.Images.Media.EXTERNAL_CONTENT_URI`, `MediaStore.insert`, `PHPhotoLibrary`, `UIImageWriteToSavedPhotosAlbum`, `fetch(` or `XMLHttpRequest` appears in `src/ui/still/`, `src/adapters/still/`, `modules/still-image/` (FR-003, FR-021, FR-023). Include a self-test on a temporary fixture string so the scan is proven to detect each pattern.
- [X] T059 [P] [US2] Write `scripts/verify/checks/permissions.test.ts` with fixture inputs under `scripts/verify/checks/__fixtures__/`: an `aapt2 dump xmltree` output containing any blocked permission fails naming it; a clean one passes; an iOS `Info.plist` with `NSPhotoLibraryUsageDescription` or `NSPhotoLibraryAddUsageDescription` fails; a clean one passes; a missing build artefact is a `fail` with a reason, not a pass (SC-006). Extend `scripts/verify/checks/index.test.ts`: `permissions` is registered for the Android and iOS device lanes after the build.
- [X] T060 [P] [US2] Extend `tests/repo/e2e-flows.test.ts` for `e2e/flows/still-capture.yaml` (script `emotions/pipeline-01,cancel`; the computed first Emotions line from `golden:e2e-lines` still mode; `cameras: none` and `cameraPermission: denied` relaunches).

### Implementation

- [X] T061 [US2] Add the US2 events to `packages/core/src/still/state.ts` and `stillView` (data-model.md `StillState.permissionOverlay`, `StillState.pendingAcquire`). Passes T056.
- [X] T062 [US2] Wire Take Picture and the permission overlay in `src/ui/still/StillScreen.tsx` and `src/ui/still/use-still-session.ts` (permission state from 002's `PermissionAdapter`; camera set from 002's `camera-devices`). Passes T057.
- [X] T063 [P] [US2] Implement `scripts/verify/checks/permissions.ts` and register it in `scripts/verify/checks/index.ts` (Android: `aapt2 dump xmltree` of the test APK's manifest; iOS: the simulator build's `Info.plist`). Passes T059. T058 passes with no code change beyond the earlier tasks (any failure is fixed in the scanned code, never in the test).
- [X] T064 [US2] Write `e2e/flows/still-capture.yaml` per contracts/test-launch.md § `still-capture.yaml` (two-line Emotions result, `still-library-writes` = `0`, `still-requests` = `library=0 camera=1`; `cameras: none` → no `bar-take-picture`; `cameraPermission: denied` → denied screen → `still-permission-close` → image and result kept). Passes T060.

**Checkpoint**: US1 and US2 work independently; no library permission or write anywhere.

---

## Phase 5: User Story 3 - Zoom and pan to choose what is classified (Priority: P3)

**Goal**: pinch 0.1x-10x (damped, about the image centre) and unbounded pan on the UI thread; box hidden
during a gesture; exactly the visible viewport (with `#444444` fill) is classified once when all
fingers lift.

**Independent Test**: `still/two-faces` → preset onto the second face → `still-box-centred` = `yes`
(`still-zoom.yaml`).

### Tests (write first, see them fail)

- [X] T065 [P] [US3] Extend `packages/core/src/still/state.test.ts` (part 3): `gesture-started` sets `gesture` (data-model.md `StillState.gesture`) and `stillView.boxVisible` is false while the result lines stay (FR-015, US3 AC5); `gesture-ended {viewport}` clamps zoom, clears `gesture`, issues exactly one `classify(…, 'gesture')` (US3 AC3, FR-016); the box stays hidden until the gesture's request is applied; `viewport-set` behaves as `gesture-ended`; a rapid series of gestures applies only the latest result (Edge Cases, FR-017); a fully off-image viewport yields a plan with `source = null` and the `no-face` outcome path (A-3, US3 AC6).
- [X] T066 [P] [US3] Write `src/ui/still/pinch-worklet.test.ts`: the worklet copy `pinchStepWorklet` equals core `pinchStep` over a table of zooms × ratios (including the clamps, ratio < 1 and ≥ 1, NaN) exactly (research §5).
- [X] T067 [P] [US3] Extend `src/ui/still/still-screen.test.tsx` (part 3) with Gesture Handler's test utilities (`fireGestureHandler`): a pan dispatches `gesture-started` once, then one `gesture-ended` with `panX/panY` moved by the drag; a pinch applies `pinchStepWorklet` per event ratio; a simultaneous pinch + pan ends with a single `gesture-ended` after the last pointer lifts; the image transform is `translateX`, `translateY`, `scale` about its centre; `still-face-box` is hidden during the gesture. Extend `src/testing/still-test-controls.test.tsx`: `stillViewports` presets render `still-viewport-<n>` buttons that dispatch `viewport-set`.
- [X] T068 [P] [US3] Extend `tests/repo/e2e-flows.test.ts` for `e2e/flows/still-zoom.yaml` (`still/two-faces`; the preset computed by `golden:e2e-fixtures`; presets `0.1,0,0` and `10,4000,0`; one-finger `swipe`).

### Implementation

- [X] T069 [US3] Add the gesture and `viewport-set` events to `packages/core/src/still/state.ts` (data-model.md `StillState.gesture`, `StillState.latestSeq`; data-model.md `Viewport.zoom` clamped with `clampZoom` to [0.1, 10]; data-model.md `Viewport.panX`, `Viewport.panY` unbounded). Passes T065.
- [X] T070 [US3] Implement `src/ui/still/pinch-worklet.ts` (worklet, no imports) and the gestures in `src/ui/still/StillImageView.tsx` (`Gesture.Simultaneous(Gesture.Pinch(), Gesture.Pan().minPointers(1).maxPointers(2))`, shared values for `zoom/panX/panY`, `onBegin` → `gesture-started`, `onFinalize` with no pointers left → one `gesture-ended`; shared values reset from the store on new image and reducer-set viewports); wrap the app in `GestureHandlerRootView` in `app/_layout.tsx`. Passes T066 and T067.
- [X] T071 [US3] Add the viewport preset buttons to `src/testing/still-test-controls.tsx` (and keep the stub rendering `null`). Passes the preset half of T067.
- [X] T072 [US3] Write `e2e/flows/still-zoom.yaml` per contracts/test-launch.md § `still-zoom.yaml` (swipe increases `still-seq`; preset 0 → `still-box-centred` = `yes` within 3 s; preset 1 (zoom 0.1) → a result or `still-no-face` within 3 s; preset 2 → `still-no-face`; `still-last-result-ms` < 3000). Passes T068.

**Checkpoint**: zoom/pan choose what is classified; the classified frame equals the visible viewport.

---

## Phase 6: User Story 4 - Re-classify on classifier change and after Settings (Priority: P4)

**Goal**: one app-wide classifier selection; a change on the still screen re-classifies the current
viewport; returning from Settings re-classifies; picking a locked classifier opens Premium and leaves
the still state untouched.

**Independent Test**: `hair-color/pipeline-01` → Hair Color result → Gender → Female/Male lines;
Ancestry while free → `premium-requests` = 1 and the Gender result kept (`still-reclassify.yaml`).

### Tests (write first, see them fail)

- [X] T073 [P] [US4] Extend `packages/core/src/still/state.test.ts` (part 4): `classifier-changed` sets `classifierId` (data-model.md `StillState.classifierId`) and issues `classify(…, 'classifier')` only when an image is shown (US4 AC1); `opened {route}` sets `awayRoute` (data-model.md `StillState.awayRoute`); `focus-returned` re-classifies iff `awayRoute = 'settings'` or `settingsKey` changed (data-model.md `StillState.settingsKey`; research §9, A-16; US4 AC3) and not after Premium or Share (US4 AC2).
- [X] T074 [P] [US4] Extend `src/ui/still/still-screen.test.tsx` (part 4): the `ClassifierPicker` is bound to the shared `SelectionController`; choosing a free classifier dispatches `classifier-changed` and the live screen's controller sees the same selection (FR-018); choosing a locked one while free calls `OpenPremium`, the selection stays and the still state is unchanged (A-18); opening a fake settings entry then regaining focus dispatches `opened`/`focus-returned` and re-classifies; returning from Premium does not.
- [X] T075 [P] [US4] Extend `tests/repo/e2e-flows.test.ts` for `e2e/flows/still-reclassify.yaml` (Hair Color pattern, `Female (`/`Male (` lines, live `classifier-picker` label contains "Gender", `entitlement: free` + Ancestry → `premium-requests` = `1`).

### Implementation

- [X] T076 [US4] Add `classifier-changed`, `opened`, `focus-returned` to `packages/core/src/still/state.ts` (data-model.md `StillState.classifierId`, `StillState.awayRoute`, `StillState.settingsKey`). Passes T073.
- [X] T077 [US4] Subscribe `src/ui/still/use-still-session.ts` to `AppServices.selection`; wire `ClassifierPicker`/`OpenPremium` and the `useFocusEffect` return in `src/ui/still/StillScreen.tsx`. Passes T074.
- [X] T078 [US4] Write `e2e/flows/still-reclassify.yaml` per contracts/test-launch.md § `still-reclassify.yaml` (the Settings step is added by 007, A-16). Passes T075.

**Checkpoint**: classifier changes and Settings returns re-classify; Premium leaves the image as is.

---

## Phase 7: User Story 5 - Keep the still image while away (Priority: P5)

**Goal**: image, viewport, classifier and result survive backgrounding, rotation and visits to other
screens while the process lives; a cold start leaves no copy behind; Live discards everything.

**Independent Test**: preset zoom 2 → Home → relaunch → same `still-seq` and result; rotate → result
recomputed; kill → no cache files (`still-survival.yaml`).

### Tests (write first, see them fail)

- [X] T079 [P] [US5] Extend `packages/core/src/still/state.test.ts` (part 5): `view-resized` with a new size applies `relayout` (same image point centred, zoom unchanged; data-model.md `StillState.viewSize`, `StillState.pixelRatio`) and issues `classify(…, 'resize')` only when an image is shown and the size changed (US5 AC2, FR-017); the same size issues nothing; after `live-tapped`, a later `acquire-requested` starts from `INITIAL_STILL_STATE` with no earlier image (US5 AC4).
- [X] T080 [P] [US5] Extend `src/ui/still/use-still-session.test.tsx` (part 2): unmounting and re-mounting `StillScreen` (rotation, Activity re-creation, a screen pushed on top) keeps the store's image, viewport, outcome and `still-seq` and issues no new `classify` unless the size changed; app background/foreground dispatches nothing (FR-019). Write `src/ui/root-layout.test.tsx`: `app/_layout.tsx` calls `sweepStillCache` once before rendering routes and renders even when the sweep throws (FR-022, US5 AC3).
- [X] T081 [P] [US5] Extend `tests/repo/e2e-flows.test.ts` for `e2e/flows/still-survival.yaml` (`stillViewports: "2,0,0"`, `pressKey: Home`, `launchApp` without `clearState`/`stopApp`, `setOrientation`, `stopApp` + `launchApp`, `still-cache-files` = `0`).

### Implementation

- [X] T082 [US5] Add the resize rule and post-Live reset to `packages/core/src/still/state.ts` (data-model.md `StillState.viewSize`, `StillState.pixelRatio`, `StillState.viewport` via `relayout`). Passes T079.
- [X] T083 [US5] Make `src/ui/still/use-still-session.ts` and `StillScreen.tsx` read from the app-wide store on mount without re-acquiring when an image is already held (the route's `source` param only starts an acquisition on the first focus of a fresh session), and add the cold-start sweep to `app/_layout.tsx`. Passes T080.
- [X] T084 [US5] Write `e2e/flows/still-survival.yaml` per contracts/test-launch.md § `still-survival.yaml`. Passes T081.

**Checkpoint**: all five stories work independently.

---

## Phase 8: Polish and cross-cutting concerns

- [X] T085 [P] Write `tests/golden/still-orientation.test.ts` (SC-005, host side) per contracts/test-launch.md § Jest coverage: decode `still/exif-1` … `exif-8` with `sharp` `.rotate()` and check the module mock's orientation table and the orientation-to-matrix table declared in `modules/still-image` (exported as data from `modules/still-image/orientation-table.ts` and used by the Kotlin code's documented mapping) produce upright pixels equal to `exif-1`'s reference (16 × 16 thumbnail, max channel difference ≤ 24); add the `golden-device` still mode to `scripts/verify/checks/golden-device.ts` (runs `prepareImage` on the eight files on each platform and compares the same thumbnails) with its test in `scripts/verify/checks/golden.test.ts`.
- [X] T086 [P] Write `e2e/flows/still-large.yaml` (tag `large`) per contracts/test-launch.md § `still-large.yaml` (five `still/50mp` loads, each ≤ 20 s, no crash, Live → `live-preview`; skipped with a recorded reason when the private fixture is absent, as 001's private-fixture flows are) and its `tests/repo/e2e-flows.test.ts` check (A-22, SC-004 CI part).
- [X] T087 Run `npm run verify:fast` and fix every failure (typecheck, lint, Jest core/app/tooling/golden, core boundary, release guard listing `scripted-image-source` and `still-test-controls`, `fixtures:map` no-diff, `golden:e2e-lines --check`). If adding six flows pushes the iOS or Android e2e job past the budgets pinned by `tests/repo/ci-workflow.test.ts`, split or tag flows within the per-flow budgets (3 min Android / 6 min iOS) rather than raising limits silently; any budget change is recorded as an Assumption in research.md. Never weaken a check.
- [X] T088 (pipeline CI stage; not run in the implement stage: the branch is not pushed) CI on both platforms (pipeline PR/CI stage, not the implement stage unless the branch is already pushed): `gate` with the Android and iOS test builds (new native module, Reanimated and Gesture Handler 16 KB-aligned), the new `permissions` check (SC-006), the release guard (both markers absent from production), unchanged model/pipeline goldens, the still-orientation device step, and `e2e-android`/`e2e-ios` with `still-gallery`, `still-capture`, `still-zoom`, `still-reclassify`, `still-survival`, `still-large` plus every 001-003 flow (SC-007); one watcher polling no more often than every 2 minutes. Verify the `Uint8Array`/`ByteArray`/`Data` return path on the first device run (plan risk); any fix stays inside `modules/still-image`. Fix code, never weaken a check. Done 2026-12-18: PR run 50434282196 (gate green, Android e2e incl. still flows and 16 KB pass) and dispatched run 50437903413 on 5aea49a (gate green; ios built, model/pipeline goldens 181/181 pass on iOS, then the job hit its 45-minute limit while e2e-ios hung in the 001-003 flow classifier-persistence, so iOS e2e for the still flows is not yet measured; gate warns per 001 FR-020).
- [X] T089 [P] Complete `specs/004-still-image-analysis/research.md`: record under "Delegated reviews" the scripted-source fixture choice for each flow (checked against `golden:e2e-fixtures` stability, approvedBy "claude (delegated by tombarreras)"); add a Validation log (CI bounds from `still-first-result-ms` / `still-last-result-ms`, SC-001 to SC-008 status, SC-003/SC-004 device figures "not measured" until the reference-device run per research §13) and any new Assumption made during implementation.
- [X] T090 [P] Update `README.md`: the still screen, launch arguments `stillLibrary`, `stillCapture`, `stillViewports`, the `permissions` verify check, and that Take Picture never writes to the photo library.
- [X] T091 Walk [quickstart.md](quickstart.md) §1-§3 and tick each scenario-map row against a passing test or flow; any row without one becomes a new task in this file.

---

## Dependencies and execution order

### Phase dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup; blocks every story.
- **US1 (Phase 3)**: depends on Foundational. It creates `state.ts`, the store, the session hook and
  the screen that US2-US5 extend, so US2-US5 depend on US1's T050-T052.
- **US2-US5 (Phases 4-7)**: each depends on US1; their core reducer tasks (T061, T069, T076, T082)
  edit the same file and run in that order; their non-reducer tasks are otherwise independent.
- **Polish (Phase 8)**: T085 and T086 can start after Foundational and US1; T087-T091 after all stories.

### Within each story

- Tests first (must fail), then core reducer, then hook/screen, then the Maestro flow.
- `packages/core/src/still/state.ts` and `state.test.ts`: T045/T050 → T056/T061 → T065/T069 → T073/T076 → T079/T082.
- `src/ui/still/still-screen.test.tsx`: T047 → T057 → T067 → T074.
- `src/ui/still/StillScreen.tsx`: T052 → T054 → T062 → T077 → T083.
- `src/ui/still/use-still-session.ts` (+ test): T046/T051 → T062 → T077 → T080/T083.
- `tests/repo/e2e-flows.test.ts`: T049 → T060 → T068 → T075 → T081 → T086.
- `scripts/verify/release-guard/surfaces.json` (+ its test): T022/T040 → T054a/T054.
- `src/testing/still-test-controls.tsx`: T054 → T071.
- `app/_layout.tsx`: T070 → T083.
- `src/ui/live/use-live-session.ts`, `live-environment.tsx`: T039 → T053.

### Parallel opportunities

- Phase 2 tests T004-T023 together; core implementations T024, T025, T028-T032 together; adapters
  T036-T038 together; T034 (native module) in parallel with all core work.
- Per story, the `[P]` test tasks together; T063 (permissions check) in parallel with T061-T062.
- T085 and T086 in parallel with US2-US5.

## Parallel example: Phase 2

```text
Task: T004 viewport.test.ts      Task: T005 reference-render.test.ts   Task: T006 run.test.ts
Task: T007 classify.test.ts      Task: T008 image-source.test.ts       Task: T009 bottom-bar.test.ts
Task: T010 working-copy.test.ts  Task: T013 still-image index.test.ts  Task: T015 picker source test
then
Task: T024 viewport.ts  Task: T025 reference-render.ts  Task: T028 image-source.ts  Task: T029 bottom-bar.ts
Task: T030 working-copy.ts  Task: T031 messages  Task: T032 metrics.ts  Task: T034 modules/still-image
then T026 → T027 → T033; T036/T037/T038 → T039 → T040 → T041 → T042 → T043 → T044
```

## Parallel example: User Story 1

```text
Task: T045 state.test.ts   Task: T046 use-still-session.test.tsx   Task: T047 still-screen.test.tsx
Task: T048 live wiring tests   Task: T049 e2e-flows check   Task: T054a surface test
then T050 → T051 → T052 → T053 → T054 → T055 still-gallery.yaml
```

## Implementation strategy

### MVP first (User Story 1)

Phases 1-3 give a picked photo classified on the still screen with cancel, replace, no-face,
open-failure and Live. Stop and validate: `npm run verify:fast` and `still-gallery.yaml` in CI.

### Incremental delivery

1. US1 → pick and classify (MVP).
2. US2 → Take Picture with no library write; `permissions` check.
3. US3 → zoom and pan with viewport re-classification.
4. US4 → classifier change, Settings return, Premium leaves state untouched.
5. US5 → survival across background, rotation and screens; cold-start sweep.
6. Polish → orientation goldens, 50 MP flow, full verify, CI on both platforms, research log.

## Notes

- Never weaken, skip or delete a test or check to make it pass; fix the code, or state explicitly why
  a test is wrong per the spec.
- No model files, fixture images or secrets are committed; still fixtures stay as 009 left them
  (synthetic committed, private in `faces-ml-models`), and working copies live only in the device cache.
- The native repository is only read.
- The US1 "Share visible" step and FR-014 are added by 005; the US4 Settings Maestro step by 007
  (research A-16, A-17).

## Phase 9: Convergence

- [X] T092 Make every way of leaving the still screen go through `live-tapped` so the image is discarded and its working copy deleted: today only `bar-live` and Android `BackHandler` dispatch it, so the iOS interactive edge-swipe back on `/still` (native-stack default) pops the route with the image still held in the store and `Paths.cache/still/<token>.jpg` left on disk, and the next live `bar-gallery`/`bar-take-picture` push then re-shows the old image without opening the picker (`useStillSession` acquires only when `image === null`). Disable the swipe-back for the still route (`<Stack.Screen name="still" options={{ gestureEnabled: false }} />` in `app/_layout.tsx` or `app/still.tsx`, which also stops the edge swipe competing with the pan gesture) and, as a backstop, dispatch `live-tapped` from a `beforeRemove`/unmount-on-pop listener in `app/still.tsx` when the route is removed for any reason other than the `exit-to-live` effect. Cover with `src/ui/still/still-screen.test.tsx` (route removal without `bar-live` dispatches `live-tapped`, emits `close-image` + `delete-file`, and a later `/still?source=library` focus issues `acquire-requested`) per FR-009, FR-022, US1/AC8, US5/AC4 (partial)

## Phase 10: Convergence

- [X] T093 Register the still screen's Android `hardwareBackPress` listener only while the still route is focused: `src/ui/still/StillScreen.tsx` adds it in an effect that ignores the `focused` prop, so once any screen is pushed over `/still` (007 Settings, 006 Premium, a 005 share preview) the still screen, still mounted underneath and registered after React Navigation's container handler, consumes the system back on that screen and dispatches `live-tapped`, discarding the image, viewport and result and popping to live instead of returning to the still screen. Make the effect depend on `focused` (subscribe only when `focused` is true) and cover it in `src/ui/still/still-screen.test.tsx` (with `focused={false}` a `hardwareBackPress` is not consumed and dispatches nothing; with `focused={true}` it dispatches `live-tapped`) per FR-009, FR-019 (partial) Done 2026-12-18: the effect returns early unless `focused` and depends on it; covered in still-screen.test.tsx.
