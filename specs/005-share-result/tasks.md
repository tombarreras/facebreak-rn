---

description: "Task list for feature 005-share-result"
---

# Tasks: Share Result

**Input**: Design documents from `specs/005-share-result/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (Principles II-V) requires a Jest test for every core module,
golden discipline for recorded outputs, and Maestro flows on the fake camera / scripted image source
for every user-facing flow. Every task that changes behaviour is paired with the test that proves it:
core logic with a `packages/core/src/**/*.test.ts` Jest test (project `core`), the native-module
wrapper, adapters, test-only surfaces and UI with a `src/**/*.test.ts(x)` or `modules/**/*.test.ts`
Jest test (project `app`, `jest-expo`), scripts and repository rules with `scripts/**/*.test.ts` /
`tests/repo/*.test.ts` (project `tooling`), the rendered share image with the `golden-share-android`
/ `golden-share-ios` device step against recorded references, and each user story's primary scenario
with a Maestro flow ([contracts/test-launch.md](contracts/test-launch.md)) plus its
`tests/repo/e2e-flows.test.ts` check. Within each phase, test tasks come first and MUST fail before
the implementation task they cover is done. Tasks that only add data or configuration name the test
that covers them. Existing tests and goldens are never edited to make them pass; 005 only adds cases.

**Organization**: tasks are grouped by user story in spec priority order: US1 (P1, still), US2 (P1,
live), US3 (P2, availability), US4 (P3, failures and clean-up). Shared files edited by several stories
are listed under "Within each story" with their edit order.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story the task belongs to (US1-US4)
- Every task names its exact file paths

## Path conventions

Paths follow [plan.md, Project Structure](plan.md#project-structure):
- pure core in `packages/core/src/share/` (plus small changes in `live/pipeline.ts`,
  `live/screen-state.ts`, `i18n/`), Jest project `core`
- local Expo module in `modules/share-image/` (Kotlin, Swift + podspec, TypeScript wrapper, Jest mock)
- Expo app in `app/` and `src/` (adapters in `src/adapters/share/`, UI in `src/ui/share/`,
  `src/ui/live/`, `src/ui/still/`; test-only code in `src/testing/` with production stubs in
  `src/testing-stub/`), Jest project `app`
- scripts in `scripts/`, repository tests in `tests/repo/`, references in `golden/references/share/`
- Maestro flows in `e2e/flows/`

Data-model citations use the form "data-model.md `Entity.field`". Native behaviour references are in
`C:\projects\tombarreras\facebreak` (read only, never modified), chiefly `ShareUtils.kt`,
`LivePreviewActivity.startShareIntent` / `getBitmapOfDisplayedImage` and `ImageUtils.saveImageToCache`.

---

## Phase 1: Setup (shared infrastructure)

**Purpose**: the pinned share dependency, empty folders and barrels, so every later task compiles.

- [X] T001 Add `expo-sharing` **58.0.24** to `package.json` and `package-lock.json` with an exact version (`npm install --save-exact expo-sharing@58.0.24`, research §1). Add no config plugin to `app.config.ts`. Add a `jest.mock('expo-sharing', …)` entry (recording `shareAsync` calls, `isAvailableAsync` → true) to the `app` Jest project setup file used by 004's module mocks. Covered by T013 and T016.
- [X] T002 [P] Create the empty barrel `packages/core/src/share/index.ts` and add `export * from './share/index.ts'` to `packages/core/src/index.ts`; create the folders `src/adapters/share/`, `src/ui/share/` and `modules/share-image/` (placeholder `index.ts` only where the compiler needs one).
- [X] T003 Run `npx tsc -b`, `npx eslint . --max-warnings 0` and `npx jest` and confirm the gate is still green after T001-T002 (no behaviour change).

**Checkpoint**: the dependency installs and compiles; the gate is still green.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the pure share core (files, header, text layout, composition, controller, snapshots and
control rules), the live frame pairing, strings, the `share-image` native module and its mock, the
share adapters and cold-start sweep, the `InteractionSink`, the recording share target and its
launch argument, the `useShare` hook, the bottom-bar control state, and the privacy repo test. Every
story needs these.

**CRITICAL**: no user story work starts until this phase is complete.

### Tests (write first, see them fail)

- [X] T004 [P] Write `packages/core/src/share/files.test.ts` per [contracts/share-core.md](contracts/share-core.md) § `files.ts`: `SHARE_CACHE_DIR` = `share`; `shareFileName(7)` = `7.jpg`; `isShareCacheUri` true for `file://` URIs under `<cacheRoot>/share/` (with and without trailing slash on the root, including `<token>.jpg.part`), false for `<cacheRoot>/still/…`, `content://`, `ph://`, paths outside the root and `..` escapes (data-model.md § Files, FR-025).
- [X] T005 [P] Write `packages/core/src/share/header.test.ts`: `headerText(template, classifierName)` replaces `{classifier}` and `{logo}` in `share.header` for every classifier in 003's catalogue (English and Spanish display names); the logo is always the untranslated `SHARE_LOGO` "FaceBreak" (data-model.md § Constants); a display name carrying 003's premium marker ("* ") is rejected or never produced by the snapshot builder (FR-013, data-model.md `ShareSnapshotBase.classifierName`); a template with `{logo}` placed first still yields the logo run at its template position; `headerWords` splits into words with the logo as its own italic item.
- [X] T006 [P] Write `packages/core/src/share/text-layout.test.ts` per research §6, A-19: `textToMeasure` lists each distinct word once per style (`regular`, `semibold`, `italic`), the space per style, and characters of words that can be over-long; `textMetricsFrom(request, widths)` scales linearly from `MEASURE_REFERENCE_PX` (data-model.md § Constants) and throws on a length mismatch; `wrapWords` greedy wrap with the 2 % safety margin, continuation lines indented by one font size (002 FR-024), a single over-long word broken by characters; `fitDisclaimer` keeps one line when it fits, shrinks to `RESULT_FONT_SIZE_SMALL × fontScale × s` then wraps (FR-014, clarify "Disclaimer overflow").
- [X] T007 [P] Write `packages/core/src/share/compose.test.ts` per research §7 and data-model.md § Share composition invariants, with a deterministic fake `TextMetrics` (`0.55 × size × length`): `shareOutputSize` = `round(viewSize × pixelRatio)` and uniform scaling to ≤ `SHARE_MAX_SIDE` (data-model.md `ShareComposition.width`, `ShareComposition.height`, A-8); `ShareComposition.quality` is 100 (data-model.md `ShareComposition.quality`); `background` `#444444` (data-model.md `ShareComposition.background`); `photo` is a `frame` layer for live and a `working-copy` layer for still (data-model.md `PhotoLayer.kind`); `box` is null only when the snapshot has no box and is otherwise present (data-model.md `ShareComposition.box`); `bands` holds the header band then the disclaimer band (data-model.md `ShareComposition.bands`); layer order photo → box → bands → texts with texts ordered result, header, disclaimer (FR-010, data-model.md `ShareComposition.texts`); header first baseline at 1.25 × size, pitch 1.5 × size, x = 0.5 × size, band from 0 (FR-013, A-21); exactly one run with `italic: true`, text `FaceBreak`, role `logo`, on the last header line (data-model.md `TextRun.italic`, `TextRun.role`); header size = result size, disclaimer size = 0.75 × result size, bands `rgba(0,0,0,0.5)` with white text and no shadow (FR-015, data-model.md `BandLayer.color`, `TextRun.color`, `TextRun.shadow`, A-20); result runs semibold (data-model.md `TextRun.weight`, only `regular` or `semibold`) in the user's colour with the (-2, 2) dp radius 3 dp shadow, joined per original line equal `snapshot.lines` (FR-012, data-model.md `ShareSnapshotBase.lines`); one disclaimer group per framing key in order, Ancestry adds its line after the entertainment line (FR-014, A-22, data-model.md `ShareSnapshotBase.framing`); box: live via cover fit with `mirrored` flipping the box and photo only, still box × (output / frameSize), radius 10 (data-model.md `BoxLayer.radius`), shadow (-5, 5) 60 % black (data-model.md `BoxLayer.shadow`), stroke width scaled only when capped, Transparent colours passed through (FR-008, FR-011, data-model.md `BoxLayer.rect`, `BoxLayer.strokeWidth`, `ShareTextStyle.boxColor`); no text run is ever mirrored; RTL: runs right-aligned at the right inset and the logo at the logical end of the last header line (data-model.md `ShareSnapshotBase.direction`, `TextRun.align`); FR-016 for every classifier's longest result taken from 003's display goldens (`golden/display/*.json`) at fontScale 1 and 1.5 on 320x320 dp @1x, 360x640 @3x and landscape 640x360 @2x: every run and band inside the image, header band, result block and disclaimer band do not intersect, A-23 last-resort scaling never below `MIN_FIT_TEXT_PX`; `ShareLayoutError` for zero-size view, empty lines and NaN.
- [X] T008 [P] Write `packages/core/src/share/controller.test.ts` per data-model.md § Share controller transitions table: every row (idle tapped with snapshot → composing with `interaction`, `clear-files`, `compose` in that order; tapped with null → no effect; taps while `composing` / `sheet` ignored (FR-021); `composed` → `hand-off`; `compose-failed` → `delete-file` + `show-failed`; `handed-off` completed/cancelled → idle, file kept, no message (FR-022, FR-026); `hand-off-failed` → `delete-file` + `show-failed`; stale tokens ignored) citing data-model.md `ShareState.phase`, `ShareState.token`, `ShareState.currentFile`, `ShareState.lastOutcome`, `ShareState.failedNotice`; invariants over ten consecutive shares with mixed outcomes applied to a fake file set: at most one file after every step (SC-004), `show-failed` at most once per accepted tap, `interaction` exactly once per accepted tap whatever the outcome (FR-029).
- [X] T009 [P] Write `packages/core/src/share/snapshot.test.ts` per contracts/share-core.md § Key signatures and data-model.md § Share availability: `liveShareControl` visible iff `built.has('share')` and the camera runs (hidden with permission denied / no camera, FR-002), enabled iff mode `live`, `view.box` set, `view.lines.length > 0`, no analysis error (A-10, FR-003), `busy` passed through (data-model.md `ShareControl.visible`, `ShareControl.enabled`, `ShareControl.busy`); `stillShareControl` visible iff built (independent of camera), enabled iff box shown, lines present, not loading, phase `showing`, disabled during a gesture; `liveShareSnapshot` returns null when disabled, otherwise has `source` `'live'` (data-model.md `LiveShareSnapshot.source`) and holds `view.frame` (the frame the box came from, data-model.md `LiveShareSnapshot.frame`), the box, `mirrored` from the front lens (data-model.md `LiveShareSnapshot.mirrored`), the displayed lines array by identity, the classifier display name without the premium marker, framing texts from 003 `framingLines`, the header template, settings (data-model.md `ShareTextStyle.boxColor`, `ShareTextStyle.boxWidthPx`, `ShareTextStyle.textColor`, `ShareTextStyle.fontScale`), view size and pixel ratio; `stillShareSnapshot` returns null when disabled, otherwise has `source` `'still'` (data-model.md `StillShareSnapshot.source`) and holds the working-copy path and size, the viewport, the box and the classified frame size (data-model.md `StillShareSnapshot.image`, `StillShareSnapshot.viewport`, `StillShareSnapshot.box`, `StillShareSnapshot.frameSize`); building a snapshot never mutates its inputs (deep-frozen inputs, FR-009).
- [X] T010 [P] Add a new test to `packages/core/src/live/pipeline.test.ts` (existing tests unchanged): after `compose`, `LiveViewState.frame` is the exact `Frame` whose detection produced the published `box` and `frameSize`, null exactly when `box` and `frameSize` are null; over a sequence whose result changes every frame, the published `frame.sequence` always matches the frame that produced `lines` (SC-002, data-model.md § Live screen additions `LiveViewState.frame`, research A-6).
- [X] T011 [P] Extend `packages/core/src/i18n/messages.test.ts`: `EN_MESSAGES` has `bar.share` "Share", `share.header` "{classifier} prediction brought to you by {logo}", `share.chooserTitle` "Send to…" (single ellipsis character), `share.failed` "Failed to share image" exactly as in [contracts/share-ui.md](contracts/share-ui.md) § Strings; `messagesFor('es')` falls back to English for them (A-15; 008 translates).
- [X] T012 [P] Write `modules/share-image/index.test.ts` (project `app`) per [contracts/share-image-module.md](contracts/share-image-module.md): the wrapper rejects width/height < 1 or > 4096, an RGBA buffer whose length is not `width × height × 4` for a `frame` photo, a missing buffer for a `frame` photo, and a `destPath` outside `cache/share` (`isShareCacheUri`), all with `ERR_SHARE_INPUT` before calling native; rejects a native result whose size differs from the composition. Mock (`modules/share-image/mock.ts`): `measureText` returns `0.55 × size × length` (italic and semibold 5 % wider); `composeShareImage` validates like the wrapper, records the composition, writes one small marker file to 004's fake file system and returns its size.
- [X] T013 [P] Extend `src/config/app-config.test.ts` and `scripts/verify/checks/permissions.test.ts`: no `expo-sharing` plugin entry in any variant; no new Android permission or iOS usage description (no photo-library add/write permission) after adding `expo-sharing` (research §1, FR-025); the `permissions` check fixture with `expo-sharing`'s manifest `<queries>` entry still passes.
- [X] T014 [P] Write `src/adapters/share/share-files.test.ts` with 004's fake `expo-file-system`: `shareFilePath(token)` is `Paths.cache/share/<token>.jpg`; `clearShareCache()` deletes every file (including `.part`) in `Paths.cache/share/` and ignores a missing folder; `deleteShareFile(uri)` refuses any URI for which `isShareCacheUri` is false and swallows "not found"; `countShareFiles()` counts files in the folder; extend the cold-start test (the existing test of `src/ui/cold-start.ts`, or a new `src/ui/cold-start.test.ts`) so `sweepOnColdStart` also clears `Paths.cache/share/` (FR-026).
- [X] T015 [P] Write `src/adapters/share/share-composer.test.ts` with the `share-image` mock: one `measureText` call per share with `textToMeasure(snapshot)` items at `MEASURE_REFERENCE_PX`; `composeShare` result passed to `composeShareImage` with `shareFilePath(token)`; live snapshots pass the frame's RGBA bytes, still snapshots pass none and a `working-copy` photo layer built with 004's `renderPlan(…, SHARE_MAX_SIDE)` (research §3, A-9); any throw from core or module rejects so the hook maps it to `compose-failed`; no logging.
- [X] T016 [P] Write `src/adapters/share/system-share-target.test.ts` with the `expo-sharing` mock: `share({ fileUri, mimeType, chooserTitle })` calls `shareAsync(fileUri, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle })` with exactly those three option keys (FR-019, FR-020, data-model.md § Constants `SHARE_MIME_TYPE`, `SHARE_UTI`); resolves `'completed'` when `shareAsync` resolves (A-14); rejects when it rejects.
- [X] T017 [P] Extend `src/ui/app-services.test.ts`: `getAppServices().interactions` is an `InteractionSink` whose `nonClassifierInteraction()` is a no-op in production and is counted in test builds (A-17, data-model.md § Interaction sink).
- [X] T018 [P] Write `src/testing/recording-share-target.test.ts` and `src/testing-stub/recording-share-target.test.ts` per contracts/test-launch.md: with no `shareScript` the system target is used; each share consumes one step (`complete` → `'completed'`, `cancel` → `'cancelled'`, `fail` → rejects, `compose-fail` → the wrapped composer writes a partial `.part` file then throws); an exhausted script answers `complete`; each request is recorded (file exists, byte size, `images=1 texts=0`, the snapshot's frame sequence or `n/a`, tap → hand-off ms); the stub re-exports the system target and has no marker. Extend `tests/repo/testing-stubs.test.ts` and `scripts/verify/release-guard/release-guard.test.ts`: surface `recording-share-target` is registered with requirement `005 FR-024, FR-028`, marker `FACEBREAK_RECORDING_SHARE_TARGET`, modules `recording-share-target.ts` and `share-test-diagnostics.tsx` under `src/testing/`, each with a stub in `src/testing-stub/`.
- [X] T019 [P] Extend `src/adapters/launch-args.test.ts`: `shareScript` parsed as comma-separated steps from `complete`, `cancel`, `fail`, `compose-fail` (whitespace trimmed); an empty item or an unknown step raises `LaunchArgumentsError` naming `shareScript`; the production variant ignores it (A-24).
- [X] T020 [P] Write `tests/repo/share-privacy.test.ts` per research §11: scan `src/ui/share/`, `src/adapters/share/`, `modules/share-image/` (TS, Kotlin, Swift) and `packages/core/src/share/` and fail on `expo-media-library`, `MediaStore`, `PHPhotoLibrary`, `UIImageWriteToSavedPhotosAlbum`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `console.log`, `getSharedPayloads`, `getResolvedSharedPayloadsAsync`, `useIncomingShare`, and any `message`/`subject`/`url` key in a `shareAsync` options object (FR-020, FR-025, FR-027); include a self-test with an inline offending sample so the scanner is proven to detect each pattern.
- [X] T021 [P] Write `src/ui/share/use-share.test.tsx` per contracts/share-ui.md § Hook with fake composer, target, files and interactions: `share(null)` does nothing; an accepted tap runs `interactions.nonClassifierInteraction()`, `files.clear()`, compose, hand-off in order; `busy` true from tap until the sheet resolves; taps while busy ignored (one hand-off for a double tap, FR-021); `onSheetChange(true/false)` around the hand-off; compose or hand-off failure increments `failedNotice` once and deletes the file; cancel shows nothing (FR-022); unmount during composing lets the work finish and deletes the file only on failure.
- [X] T022 [P] Extend `src/ui/live/bottom-bar.test.tsx` per contracts/share-ui.md § Bottom bar: `bar-share` has `accessibilityLabel` "Share" (FR-004), `accessibilityState.disabled` = `!enabled` and `busy` from `controls.share`, 40 % opacity and no `onPress` call when disabled; a `share` entry without a `controls` entry renders disabled; every existing bottom-bar case unchanged.

### Implementation

- [X] T023 [P] Implement `packages/core/src/share/files.ts` (`SHARE_CACHE_DIR`, `shareFileName`, `isShareCacheUri`) per data-model.md § Files. Passes T004.
- [X] T024 [P] Implement `packages/core/src/share/header.ts` (`SHARE_LOGO`, `headerText`, `headerWords`) per FR-013 and data-model.md `ShareSnapshotBase.headerTemplate`. Passes T005.
- [X] T025 [P] Implement `packages/core/src/share/text-layout.ts` (`MeasureRequest`, `TextMetrics`, `MEASURE_REFERENCE_PX`, `textToMeasure`, `textMetricsFrom`, `wrapWords`, `fitDisclaimer`) per research §6, A-19. Passes T006.
- [X] T026 Implement `packages/core/src/share/compose.ts` (constants in data-model.md § Constants, `ShareComposition`, `PhotoLayer`, `BoxLayer`, `BandLayer`, `TextRun`, `ShareLayoutError`, `shareOutputSize`, `photoLayer`, `boxLayer`, `composeShare`) per research §7 (data-model.md `ShareComposition.width`, `ShareComposition.height`, `ShareComposition.quality`, `ShareComposition.background`, `ShareComposition.box`, `ShareComposition.bands`, `PhotoLayer.kind`, `PhotoLayer.source`, `PhotoLayer.dest`, `PhotoLayer.mirrored`, `BoxLayer.rect`, `BoxLayer.radius`, `BoxLayer.shadow`, `TextRun.italic`, `TextRun.align`, `TextRun.weight`, `TextRun.color`), using 002's `resultFontSize`/`frameRectToView` and 003's `framingLines` unchanged and 004's `renderPlan` with `SHARE_MAX_SIDE`. Passes T007. Depends on T024, T025.
- [X] T027 [P] Implement `packages/core/src/share/controller.ts` (`SharePhase`, `ShareOutcome`, `ShareState`, `ShareEvent`, `ShareEffect`, `INITIAL_SHARE_STATE`, `shareReducer`) per data-model.md § Share controller. Passes T008.
- [X] T028 [P] Add `frame: Frame | null` to `LiveViewState` in `packages/core/src/live/pipeline.ts`, set in `LivePipeline.compose` alongside `box` and `frameSize` with no other behaviour change (data-model.md `LiveViewState.frame`). Passes T010 with every existing pipeline test, model golden and pipeline golden unchanged (Principle IV).
- [X] T029 Implement `packages/core/src/share/snapshot.ts` (`ShareDirection`, `ShareTextStyle`, `ShareSnapshot` union, `ShareControl`, `liveShareControl`, `stillShareControl`, `liveShareSnapshot`, `stillShareSnapshot`, `LiveShareContext`, `StillShareContext`) per data-model.md § Share snapshot and § Share availability (data-model.md `ShareSnapshotBase.lines`, `ShareSnapshotBase.classifierName`, `LiveShareSnapshot.source`, `LiveShareSnapshot.frame`, `StillShareSnapshot.source`, `ShareControl.enabled`). Passes T009. Depends on T028.
- [X] T030 [P] Add `bar.share`, `share.header`, `share.chooserTitle`, `share.failed` to `AppMessageKey` in `packages/core/src/i18n/messages.ts` and their English values to `packages/core/src/i18n/en.ts`. Passes T011.
- [X] T031 Export every share module from `packages/core/src/share/index.ts`; run `npx jest tests/repo/core-boundary.test.ts` and the `core-boundary` check to confirm no RN/Expo import in `packages/core/src/share/` (Principle II).
- [X] T032 Create `modules/share-image/` per contracts/share-image-module.md: `expo-module.config.json`, `index.ts` (typed wrapper with input validation and the `ERR_SHARE_*` codes), `mock.ts` (wired as 004's module mock is), Android `android/build.gradle` + `android/src/main/java/expo/modules/shareimage/ShareImageModule.kt` (`measureText` with `Paint.measureText`; `composeShareImage`: ARGB_8888 `Bitmap` + `Canvas`, background fill, frame bitmap from `ByteArray` drawn with `FILTER_BITMAP_FLAG` and a horizontal flip about the output centre when mirrored, working copy via `BitmapRegionDecoder` + `inSampleSize`, box shadow stroke then stroke with `RectF` round rect, bands, text runs with `Typeface.create(DEFAULT, 600, italic)` on API 28+ (bold below), alignment and `setShadowLayer`, `Bitmap.compress(JPEG, 100)` to `<dest>.part`, flush, rename; delete `.part` on any error), iOS `ios/ShareImageModule.swift` + `ios/ShareImage.podspec` (`CGContext` sRGB no alpha, Core Text system font with weight and italic trait, `setShadow`, `CGImageSource` + `cropping(to:)`, `CGImageDestination` `public.jpeg` quality 1.0 with no properties dictionary, `.part` + rename). No `MediaStore`/`PHPhotoLibrary`, no logging, no `.so` (FR-017, FR-025, FR-027). Add the module to the `tsconfig`/ESLint includes as `modules/still-image` is. Passes T012 (native code compiles in the CI build lanes, T083; EXIF absence is checked by T080).
- [X] T033 [P] Implement `src/adapters/share/share-files.ts` (`shareFilePath`, `clearShareCache`, `deleteShareFile`, `countShareFiles`) on `expo-file-system`, and add the `cache/share` sweep to `src/ui/cold-start.ts`. Passes T014.
- [X] T034 Implement `src/adapters/share/share-composer.ts` (`ShareComposer`: `textToMeasure` → `measureText` → `textMetricsFrom` → `composeShare` → `composeShareImage`, frame bytes for live). Passes T015. Depends on T026, T032, T033.
- [X] T035 [P] Implement `src/adapters/share/system-share-target.ts` and the core `ShareTarget` port type (in `packages/core/src/share/controller.ts` or a `target.ts` exported from the barrel; request has only `fileUri`, `mimeType`, `chooserTitle`, so nothing else can be attached, FR-020). Passes T016.
- [X] T036 [P] Add `InteractionSink` (core type) and `interactions` to `src/ui/app-services.ts` (no-op until 007; counted in test builds). Passes T017.
- [X] T037 Implement `src/testing/recording-share-target.ts` (marker `FACEBREAK_RECORDING_SHARE_TARGET`, script consumption, request recording, composer wrapper for `compose-fail`) and `src/testing-stub/recording-share-target.ts`; register the `recording-share-target` surface in `scripts/verify/release-guard/surfaces.json` (both modules listed; the diagnostics module and its stub are created in T048). Passes T018 except the diagnostics assertions, which pass with T048. Depends on T035.
- [X] T038 [P] Extend `src/adapters/launch-args.ts` with `shareScript`. Passes T019.
- [X] T039 Implement `src/ui/share/use-share.ts` running `shareReducer` effects in order (FR-005: the snapshot is passed in already built, never read later). Passes T021. Depends on T027.
- [X] T040 [P] Add `controls?: Partial<Record<ActionId, { enabled: boolean; busy: boolean }>>` to `src/ui/live/BottomBar.tsx` with the share label, `accessibilityState`, 40 % disabled opacity and suppressed `onPress` (FR-004). Passes T022.
- [X] T041 Run `npx tsc -b`, `npx eslint . --max-warnings 0` and `npx jest`; all green, including T020 (`share-privacy`), with `live/pipeline.test.ts`'s existing cases and every golden unchanged.

**Checkpoint**: the core composes a verified share layout from a snapshot; the module, adapters,
recording target and hook are tested; screens are unchanged.

---

## Phase 3: User Story 1 - Share a still image result (Priority: P1) MVP

**Goal**: on the still screen, Share hands exactly one composed JPEG of the visible zoomed/panned
view, with box, result lines, header and disclaimer, to the share sheet, and nothing else.

**Independent Test**: scripted image source + recording share target; tap Share; the fake records
one image and no text; the screen is unchanged (spec US1 Independent Test, `share-still.yaml`).

### Tests (write first, see them fail)

- [X] T042 [P] [US1] Extend `src/ui/still/still-screen.test.tsx`: with a result shown, `bar-share` is visible and enabled; tapping it builds a `StillShareSnapshot` from the current viewport, the `still-image-area` layout size and `PixelRatio.get()` and passes it to the composer synchronously at the tap (FR-005, FR-007); after the share the viewport, classifier, result and `awayRoute` are unchanged and no re-classification is requested (FR-009, contracts/share-ui.md § Still screen); a cancelled share shows no message (US1 AC4, FR-022); `share-interactions` incremented once (FR-029).
- [X] T043 [P] [US1] Write `src/testing/share-test-diagnostics.test.tsx` and `src/testing-stub/share-test-diagnostics.test.tsx`: the diagnostics render `share-count`, `share-attachments` (`images=<n> texts=<n>`), `share-outcome` (`none` initially), `share-files`, `share-frame-match` (`n/a` for still), `share-interactions`, `share-last-ms` from the recording target per contracts/test-launch.md § Share diagnostics; the stub renders `null`.
- [X] T044 [P] [US1] Extend `src/config/built-features.test.ts`: `BUILT_FEATURES` contains `share` in test and production variants; extend `src/ui/live/live-screen.test.tsx` so the live bar shows `bar-share` last when the camera runs (disabled until US2 wiring), and confirm every existing live and still test and every existing Maestro flow that inspects bar entries (`live-controls.yaml`, `still-gallery.yaml`) stays valid with the extra entry; if one asserts the absence of Share, record why that assertion is wrong per 002/004 (they defer Share to 005) rather than deleting it.
- [X] T045 [P] [US1] Extend `tests/repo/e2e-flows.test.ts` with the `share-still.yaml` check per contracts/test-launch.md § `share-still.yaml` (launch args `fixture`, `stillLibrary`, `shareScript: "complete,cancel"`, asserts on `share-count`, `share-attachments` = `images=1 texts=0`, `share-outcome`, `share-files` = 1, `share-interactions`, `share-last-ms` < 3000, `share-failed` not visible after cancel) and the new testIDs.

### Implementation

- [X] T046 [US1] Add `share` to `BUILT_FEATURES` in `src/config/built-features.ts`. Passes T044.
- [X] T047 [US1] Provide the share dependencies (`ShareComposer`, `ShareTarget` from the recording target factory, `ShareFiles`, `interactions`, `messages`) in `src/ui/still/still-environment.tsx`, and wire `src/ui/still/StillScreen.tsx` (and `src/ui/still/use-still-session.ts` if the snapshot needs session state): `stillShareControl` for the `bar-share` control state, `useShare`, and the tap handler that builds `stillShareSnapshot` synchronously from the displayed state. Passes T042. Depends on T039, T040.
- [X] T048 [US1] Implement `src/testing/share-test-diagnostics.tsx` and `src/testing-stub/share-test-diagnostics.tsx`; mount them where 004's `still-test-controls` / 002's `test-diagnostics` are mounted so they show on both screens in test builds. Passes T043 and the diagnostics part of T018.
- [X] T049 [US1] Write `e2e/flows/share-still.yaml` per contracts/test-launch.md § `share-still.yaml` (spec US1 Maestro primary scenario). Passes T045; runs on both platforms in CI (T083).
- [X] T050 [US1] Run `npx jest src/ui/still src/testing tests/repo` and `npx tsc -b`; green.

**Checkpoint**: Share works end to end on the still screen (MVP).

---

## Phase 4: User Story 2 - Share the live frame I saw (Priority: P1)

**Goal**: on the live screen, Share composes from the frame whose result was displayed at the tap,
mirrored as on screen with unmirrored text, and the averaging window survives the share sheet.

**Independent Test**: recorded frame sequence whose result changes between frames; tap Share at frame
N; the composition is built from frame N and its result (`share-frame-match` = `yes`).

### Tests (write first, see them fail)

- [X] T051 [P] [US2] Extend `packages/core/src/live/screen-state.test.ts` (existing cases unchanged): `share-started` sets `sharing`; `app-background` while `sharing` sets `pausedForShare`; `share-ended` clears `sharing`; `resumeKeepsWindow(state)` true exactly when `pausedForShare` (data-model.md § Live screen additions `LiveScreenState.sharing`, `LiveScreenState.pausedForShare`, research A-13).
- [X] T052 [P] [US2] Write `src/ui/live/use-live-session.test.tsx` with the fake frame source: tapping Share at any point of a sequence whose result changes every frame yields a snapshot whose `frame.sequence` equals the sequence displayed at the tap in 100 % of 50 taps (SC-002, FR-006); a share pause (background during `sharing`) followed by resume restarts the camera without `pipeline.reset('camera-restarted')` and keeps the averaging samples (US2 AC3, FR-009); an ordinary background still resets as before.
- [X] T053 [P] [US2] Extend `src/ui/live/live-screen.test.tsx`: with a result, `bar-share` is enabled; tapping passes a `LiveShareSnapshot` with the `live-preview` layout size, pixel ratio, lens mirroring for the front lens (FR-008) and the displayed lines; classification continues after the share (`live-result` updates).
- [X] T054 [P] [US2] Extend `scripts/golden/e2e-fixtures.test.ts` (the census picks a face sequence whose first-line result changes between consecutive frames, deterministically) and `tests/repo/e2e-flows.test.ts` with the `share-live.yaml` check per contracts/test-launch.md § `share-live.yaml` (`fps: "15"`, `shareScript: complete`, asserts `share-count` = 1, `share-frame-match` = `yes`, `live-result` visible again within 5 s).

### Implementation

- [X] T055 [US2] Add `sharing`, `pausedForShare`, `share-started`, `share-ended` and `resumeKeepsWindow` to `packages/core/src/live/screen-state.ts`. Passes T051.
- [X] T056 [US2] In `src/ui/live/use-live-session.ts`, expose the current `LiveViewState` for the tap handler and skip `pipeline.reset('camera-restarted')` on a restart when `resumeKeepsWindow(state)`, then clear the flag. Passes T052. Depends on T055.
- [X] T057 [US2] Wire `src/ui/live/LiveScreen.tsx` and `src/ui/live/live-environment.tsx`: share dependencies, `liveShareControl`, `useShare` with `onSheetChange` dispatching `share-started` / `share-ended`, and the tap handler building `liveShareSnapshot` synchronously from the rendered view state with `PixelRatio.get()` and the lens. Set `share-frame-match` in the recording target from the snapshot frame sequence vs the displayed sequence. Passes T053. Depends on T056.
- [X] T058 [US2] Extend `scripts/golden/e2e-fixtures.ts` to select the `share-live` fixture; record the choice under "Delegated reviews" in `specs/005-share-result/research.md` (what was checked: the result changes between consecutive frames, stable across runs; approvedBy "claude (delegated by tombarreras)"). Passes T054 (census part).
- [X] T059 [US2] Write `e2e/flows/share-live.yaml` with the fixture from T058 (spec US2 Maestro primary scenario). Passes T054; runs on both platforms in CI (T083).

**Checkpoint**: live share is paired with the displayed frame and does not disturb classification.

---

## Phase 5: User Story 3 - Share is only offered when there is something to share (Priority: P2)

**Goal**: no Share on live without camera access; Share visible but disabled (and announced so) with
no result on either screen; enabled as soon as a result is shown.

**Independent Test**: fake camera with permission denied → no `bar-share` on live; no-face frames and
a no-face still image → `bar-share` disabled and the share fake never called.

### Tests (write first, see them fail)

- [X] T060 [P] [US3] Extend `src/ui/live/live-screen.test.tsx`: permission denied and no camera → no `bar-share` (FR-002, US3 AC1); no-face frames → `bar-share` present, `accessibilityState.disabled` true, tap → composer and target never called (FR-003, FR-004, US3 AC2); a face appearing enables it with no other action (US3 AC3).
- [X] T061 [P] [US3] Extend `src/ui/still/still-screen.test.tsx`: with camera permission denied the still screen's Share still works for a loaded image (US3 AC1); no face, loading, failed and mid-gesture states → disabled and inert (A-10); result shown → enabled.
- [X] T062 [P] [US3] Extend `tests/repo/e2e-flows.test.ts` with the `share-availability.yaml` check per contracts/test-launch.md § `share-availability.yaml` (three parts; `share-count` = 0 after taps on disabled Share, SC-006).

### Implementation

- [X] T063 [US3] Close any gap T060-T061 expose in `src/ui/live/LiveScreen.tsx`, `src/ui/still/StillScreen.tsx` or `src/ui/live/BottomBar.tsx` (control state must come only from `liveShareControl` / `stillShareControl`). Passes T060, T061.
- [X] T064 [US3] Write `e2e/flows/share-availability.yaml` (spec US3 Maestro primary scenario, Maestro `enabled: false` assertions on `bar-share`). Passes T062; runs on both platforms in CI (T083).

**Checkpoint**: Share is never offered without camera access on live and never opens the sheet when
disabled.

---

## Phase 6: User Story 4 - Failures are explained and leave nothing behind (Priority: P3)

**Goal**: a translated "Failed to share image" banner once per failure, screen state unchanged, no
partial or extra files, nothing in the photo library.

**Independent Test**: share fake set to `fail` and `compose-fail`; banner shown once, same screen,
`share-files` = 0; ten successful shares leave at most one file.

### Tests (write first, see them fail)

- [X] T065 [P] [US4] Write `src/ui/share/share-failed-banner.test.tsx`: `testID="share-failed"`, text `share.failed`, `accessibilityLiveRegion="polite"`, one `AccessibilityInfo.announceForAccessibility` per `failedNotice` change, hidden after 4 s (fake timers), non-blocking (`pointerEvents="none"` or equivalent), shows nothing for `failedNotice` 0 (FR-023, A-12).
- [X] T066 [P] [US4] Extend `src/ui/still/still-screen.test.tsx` and `src/ui/live/live-screen.test.tsx` with the recording target and 004's fake file system: `fail` → banner once, result and viewport unchanged, zero files in `cache/share`; `compose-fail` → banner once, the partial `.part` file removed, zero files; ten consecutive shares with mixed outcomes → at most one file after each (SC-004, US4 AC1, AC2); no technical detail in the banner text.
- [X] T067 [P] [US4] Extend `tests/repo/e2e-flows.test.ts` with the `share-failure.yaml` check per contracts/test-launch.md § `share-failure.yaml`.

### Implementation

- [X] T068 [US4] Implement `src/ui/share/ShareFailedBanner.tsx` per contracts/share-ui.md § Failure banner. Passes T065.
- [X] T069 [US4] Render `ShareFailedBanner` keyed by `failedNotice` above the bottom bar in `src/ui/still/StillScreen.tsx` and `src/ui/live/LiveScreen.tsx`. Passes T066. Depends on T068.
- [X] T070 [US4] Write `e2e/flows/share-failure.yaml` (spec US4 Maestro primary scenario). Passes T067; runs on both platforms in CI (T083).

**Checkpoint**: every failure is explained once and cleaned up; at most one share image ever exists.

---

## Phase 7: Polish and cross-cutting concerns

**Purpose**: rendered reference images on both platforms (SC-003), recording tooling, full gate,
CI, delegated reviews and documentation.

- [X] T071 [P] Write `packages/core/src/share/reference.test.ts`: `SHARE_REFERENCE_CASES` has exactly `still-fit`, `still-zoom-pan`, `live-front-mirrored`, `long-result`, `ancestry`, `rtl` (data-model.md `ShareReferenceCase.id`), each from a committed synthetic fixture (data-model.md `ShareReferenceCase.photo`), each composing without error and satisfying FR-016; the `rtl` case has `direction` `'rtl'` with fixed test-only Arabic header template, classifier name and result lines (research A-16), its header and result runs right-aligned and the italic Latin `FaceBreak` run at the logical end of the last header line; `compareReference` fails on different dimensions, passes at exactly 1 % of pixels differing by > 24, fails just above, and treats a difference of exactly 24 as equal (data-model.md § Constants `REFERENCE_PIXEL_TOLERANCE`, `REFERENCE_MAX_DIFFERENT`).
- [X] T072 Implement `packages/core/src/share/reference.ts` and export it. Passes T071.
- [X] T073 [P] Extend `src/adapters/launch-args.test.ts` (`goldenLevel: share` accepted, error text lists it) and `src/testing/golden-runner.test.ts` (share level composes every `SHARE_REFERENCE_CASES` case with the module mock and writes each JPEG as base64 plus an `exif` presence flag into the golden results).
- [X] T074 Add `share` to `GoldenLevel` in `src/adapters/launch-args.ts` and the share mode to `src/testing/golden-runner.ts` (and its stub if the stub enumerates levels). Passes T073. Depends on T072.
- [X] T075 [P] Extend `scripts/verify/checks/golden.test.ts` for the share device check: missing reference → fail "no reference for <case>"; dimension mismatch, > 1 % pixels differing by > 24, or EXIF/GPS/XMP in a JPEG → fail; matching images → pass; extend `scripts/verify/checks/index.test.ts` for the `golden-share-android` / `golden-share-ios` registrations and `tests/repo/ci-workflow.test.ts` for the CI lanes running them and uploading results as an artifact.
- [X] T076 Add `createShareReferenceCheck` to `scripts/verify/checks/golden-device.ts` (decode with `sharp`, `compareReference`, EXIF scan), register `golden-share-android` / `golden-share-ios` in `scripts/verify/checks/index.ts`, and run them in the device lanes of `.github/workflows/ci.yml`. Passes T075.
- [X] T077 [P] Write `scripts/golden/record-share.test.ts`: `--from <dir>` reads a downloaded golden-results artifact and writes `golden/references/share/<platform>/<case>.png` for each case; refuses a case with EXIF; deterministic PNG output.
- [X] T078 Implement `scripts/golden/record-share.ts` and the `golden:record-share` script in `package.json`. Passes T077.
- [X] T079 Run `npm run verify:fast` and fix every failure (typecheck, lint, Jest core/app/tooling, core boundary, release guard listing `recording-share-target`, `share-privacy`, `testing-stubs`, `e2e-flows`). If four new flows push an e2e job past the budgets pinned by `tests/repo/ci-workflow.test.ts`, split or tag flows within the per-flow budgets (3 min Android / 6 min iOS) and record any budget change as an Assumption in research.md. Never weaken a check.
- [X] T080 Verify the shared JPEG has no EXIF/GPS/XMP on both platforms via the `golden-share-*` EXIF scan (FR-017) on the first device run (part of T083); any fix stays inside `modules/share-image`. PENDING CI (not maintainer-blocked): runs with `golden-share-*` in the first device run of the CI stage; the branch is not pushed in the implement stage. Done 2026-12-19: Android clean from run 50460370008; iOS failed in run 50471688996 (ImageIO adds an Exif and a Photoshop segment), fixed in `modules/share-image` (A-38) and clean in run 50494006838.
- [X] T081 Record the share references: from the first CI run's device-lane artifacts (where `golden-share-*` fails with "no reference"), run `npm run golden:record-share -- --from <dir>` per platform, review each of the twelve images (six cases × two platforms) and record the review under "Delegated reviews" in `specs/005-share-result/research.md` (header with italic "FaceBreak", box, every result line and disclaimer, nothing cut off or overlapping, the mirrored case mirrored only in the photo, the `rtl` case reading right to left with Arabic shaped correctly and "FaceBreak" in Latin italics; approvedBy "claude (delegated by tombarreras)"), commit `golden/references/share/{android,ios}/*.png` (synthetic only, A-18) and re-run. Calls out the new references in the PR (Principle IV). Android recorded and reviewed 2026-12-19 from run 50460370008; iOS PENDING CI (not maintainer-blocked): the `ios` job does not run for a draft pull request. Done 2026-12-19: iOS recorded and reviewed from run 50494006838 after the A-38 and A-39 fixes.
- [X] T082 [P] Complete `specs/005-share-result/research.md`: Validation log (CI `share-last-ms` bounds, SC-001 to SC-006 status, SC-001 device figure "not measured" until the reference-device check, quickstart §4), and any new Assumption made during implementation.
- [X] T083 (pipeline CI stage; not run in the implement stage unless the branch is already pushed) CI on both platforms: `gate` with the Android and iOS test builds (new `modules/share-image`, `expo-sharing`), 16 KB check, release guard (recording target absent from production), `permissions` check unchanged, unchanged model/pipeline/display goldens, the new `golden-share-*` steps, and `e2e-android` / `e2e-ios` with `share-still`, `share-live`, `share-availability`, `share-failure` plus every 001-004 flow; one watcher polling no more often than every 2 minutes. Fix code, never weaken a check. PENDING CI (not maintainer-blocked): belongs to the pipeline CI stage. Done 2026-12-19: run 50499819392 on e4207ef, gate green: static, android-build, both android shards (A-40, every 001-005 flow), android-16kb pass; golden-share-ios 6/6 against the new references, then the ios job hit its 45-minute limit during e2e-ios (gate warns per 001 FR-020), so iOS e2e for the share flows is not yet measured.
- [X] T084 [P] Update `README.md`: Share on the live and still screens, the `shareScript` launch argument, the `golden-share-*` checks and `golden:record-share`, and that share images stay in app-private cache (at most one) and are never saved to the photo library.
- [X] T085 Walk [quickstart.md](quickstart.md) §1-§3 and tick each scenario-map row against a passing test or flow; any row without one becomes a new task in this file.

---

## Dependencies and execution order

### Phase dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup; blocks every story.
- **US1 (Phase 3)**: depends on Foundational. It turns on `BUILT_FEATURES.share` and creates the
  diagnostics every flow uses, so US2-US4 flows depend on T046 and T048.
- **US2 (Phase 4)**: depends on Foundational and T046/T048; independent of US1's still wiring.
- **US3 (Phase 5)**: depends on US1 (T047) and US2 (T057), whose wiring it verifies.
- **US4 (Phase 6)**: depends on US1 (T047) and US2 (T057).
- **Polish (Phase 7)**: T071-T078 can start after Foundational; T079-T085 after all stories.

### Within each story

- Tests first (must fail), then core, then hook/screen, then the Maestro flow.
- `tests/repo/e2e-flows.test.ts`: T045 → T054 → T062 → T067.
- `src/ui/still/still-screen.test.tsx`: T042 → T061 → T066.
- `src/ui/live/live-screen.test.tsx`: T044 → T053 → T060 → T066.
- `src/ui/still/StillScreen.tsx`: T047 → T063 → T069.
- `src/ui/live/LiveScreen.tsx`: T057 → T063 → T069.
- `src/adapters/launch-args.ts` (+ test): T019/T038 → T073/T074.
- `scripts/verify/release-guard/surfaces.json` (+ test): T018/T037 → T048.
- `packages/core/src/live/pipeline.ts` → `share/snapshot.ts`: T028 → T029.
- `specs/005-share-result/research.md`: T058 → T081 → T082.

### Parallel opportunities

- Phase 2 tests T004-T022 together; core implementations T023-T025, T027, T028, T030 together;
  T032 (native module) in parallel with all core work; adapters T033, T035, T036, T038 together.
- Per story, the `[P]` test tasks together.
- US2 (Phase 4) in parallel with US1 once T046 and T048 are done.
- Polish T071-T078 in parallel with the story phases.

## Parallel example: Phase 2

```text
Task: T004 files.test.ts     Task: T005 header.test.ts     Task: T006 text-layout.test.ts
Task: T007 compose.test.ts   Task: T008 controller.test.ts Task: T009 snapshot.test.ts
Task: T010 pipeline frame    Task: T012 share-image test   Task: T014-T022 adapter/UI/repo tests
then
Task: T023 files.ts  Task: T024 header.ts  Task: T025 text-layout.ts  Task: T027 controller.ts
Task: T028 pipeline frame  Task: T030 messages  Task: T032 modules/share-image
then T026 → T029 → T031; T033/T035/T036/T038 → T034 → T037 → T039 → T040 → T041
```

## Parallel example: User Story 1

```text
Task: T042 still-screen tests   Task: T043 diagnostics tests   Task: T044 built-features test
Task: T045 e2e-flows check
then T046 → T047 → T048 → T049 share-still.yaml → T050
```

## Implementation strategy

### MVP first (User Story 1)

Phases 1-3 give Share on the still screen: compose, hand off only the image, keep at most one file.
Stop and validate: `npm run verify:fast` and `share-still.yaml` in CI.

### Incremental delivery

1. US1 → still share (MVP).
2. US2 → live share paired with the displayed frame, averaging window kept.
3. US3 → availability: hidden without camera, disabled without result.
4. US4 → failure banner and clean-up.
5. Polish → reference images on both platforms, full verify, CI, delegated reviews, docs.

## Notes

- Never weaken, skip or delete a test or check to make it pass; fix the code, or state explicitly why
  a test is wrong per the spec.
- No model files, fixture images, private photos or secrets are committed; share references are
  composed only from committed synthetic fixtures (A-18); share images live only in the device cache.
- The native repository is only read.
- RTL rendering is unit-tested (T007) and rendered on both platforms by the `rtl` reference case
  (T071, T081) with fixed test-only RTL strings; 008 adds RTL locales and their translations (A-16). The review
  streak itself is 007's; 005 only calls the `InteractionSink` (A-17).
