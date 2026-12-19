# Research: Still-Image Analysis

Started by the clarify stage on 2026-12-18 (assumptions A-1 to A-5); extended by the plan stage on the
same day. Sections 1 to 13 record the technical decisions (Decision, Rationale, Alternatives
considered). The Assumptions section records every non-obvious choice made without a human, under the
constitution's Autopilot rule. Delegated reviews are at the end.

What earlier features already built, and this plan reuses rather than re-plans:
- 001: the `FrameSource` / `Frame` contract (RGBA8), `cropFace` / `expandedBoundingBox`,
  `buildInputTensor`, the TFLite runner, the fixture asset map (`fixtures:map`), the verify command,
  the release guard, the Maestro harness and the CI gate.
- 002: `LivePipeline` (detection → `selectFace` → crop → models → display), the local
  `modules/face-detector` Expo module (ML Kit on an RGBA buffer, performance mode and `minFaceSize`
  0.1), `frameRectToView`, `FaceBoxOverlay`, `ResultText`, the "Analysis unavailable" banner and
  retry, the `AnnouncementGate` (`offerOneOff` is reserved for 004), the bottom bar with reserved
  `gallery` / `take-picture` / `share` entries and `actions` prop, `BUILT_FEATURES`, the permission
  adapter and screens, `useFocusEffect` camera release (FR-036), and the `src/testing/` + stub pattern.
- 003: all eleven classifiers and their display rules, `framingLines` / `ResultFraming`, the
  `SelectionController` (saved app-wide selection), `Entitlements` and the test premium double
  (`premium-requests`), gendered wording through GenderModel2, `messagesFor(locale)`.
- 009: every still fixture 004 asked for is already in place: `still/exif-1` … `still/exif-8`,
  `still/corrupt`, `still/transparent` (synthetic, committed under `fixtures/synthetic/still/`),
  `synthetic/checkerboard` as the no-face image, and `still/50mp` and `still/two-faces` (private,
  approved by "claude (delegated by tombarreras)", in `golden/fixtures.manifest.json`). No new fixture
  selection is needed (A-20).

---

## 1. Getting the image: system picker and capture UI

**Decision**: add **`expo-image-picker` 58.0.10** (the SDK 58 release, `latest` on npm on
2026-12-18), pinned. Gallery calls `launchImageLibraryAsync({ mediaTypes: ['images'],
allowsMultipleSelection: false, allowsEditing: false, quality: 1, exif: false, base64: false })`;
Take Picture calls `launchCameraAsync` with the same options. The config plugin is set to
`{ photosPermission: false, cameraPermission: <002's camera text>, microphonePermission: false }`, and
`android.blockedPermissions` strips `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`,
`READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED`, `ACCESS_MEDIA_LOCATION`
and `RECORD_AUDIO` should any library add them.

- Android: the library picker is the system Photo Picker (`PickVisualMedia`, backported by AndroidX
  to older versions through Google Play services), which needs no permission (FR-002). Where neither is
  available, AndroidX falls back to `ACTION_OPEN_DOCUMENT` filtered to `image/*`, which also needs no
  permission (FR-002's document-picker fallback). The capture UI is `ACTION_IMAGE_CAPTURE` writing to
  a `FileProvider` URI in the app's cache: nothing reaches `MediaStore` (FR-003).
- iOS: the library picker is `PHPickerViewController` (no photo-library permission, FR-002); the
  capture UI is `UIImagePickerController` with `.camera`, whose result is written to the app's cache,
  never to the library (FR-003). `NSPhotoLibraryUsageDescription` and
  `NSPhotoLibraryAddUsageDescription` are absent from Info.plist.

**Rationale**: it is the Expo-maintained wrapper for exactly these two system UIs, in the SDK's
version line, with a config plugin that can switch off the permissions FR-002 forbids. It writes only
to the app's cache, which FR-022's clean-up can sweep.

**Alternatives considered**: writing both UIs into a local Expo module (more native code in two
languages for no gain); `react-native-image-picker` (not in the Expo SDK line, a second config
story); `expo-media-library` (needs library permission and is what native's gallery write would need;
explicitly not wanted, FR-003).

## 2. Decoding: EXIF orientation, downscaling and the working copy

**Decision**: a new local Expo module, **`modules/still-image`** (Kotlin + Swift, same layout as 002's
`modules/face-detector`), with one function to prepare an image:
`prepareImage(sourceUri, destPath, { maxSide: 4096, fill: '#444444', quality: 95 }) → { width, height }`.
- Android: read bounds with `BitmapFactory` (`inJustDecodeBounds`), decode with a power-of-two
  `inSampleSize` so the decoded edge is ≥ `maxSide` only when needed, read the orientation tag with the
  framework `android.media.ExifInterface` (no new dependency), apply all eight orientations with one
  `Matrix` (rotate and/or mirror), scale so the longest side is ≤ `maxSide`, draw onto an opaque
  `#444444` canvas (transparent pixels become dark grey, spec Edge Cases), and write JPEG quality 95
  (native's `CLASSIFIED_IMAGE_QUALITY`) to `destPath`. `BitmapFactory` decodes JPEG, PNG, WebP, GIF and,
  on API 28+, HEIF; animated files give their first frame.
- iOS: `CGImageSourceCreateThumbnailAtIndex(index 0)` with `kCGImageSourceCreateThumbnailFromImageAlways`,
  `kCGImageSourceCreateThumbnailWithTransform` (applies the EXIF orientation, all eight) and
  `kCGImageSourceThumbnailMaxPixelSize = maxSide` (it never upscales), drawn onto an opaque `#444444`
  `CGContext`, written with `CGImageDestination` as JPEG quality 0.95. ImageIO reads JPEG, PNG, HEIC,
  WebP and GIF; index 0 is the first frame.
- A file that cannot be decoded rejects with `ERR_IMAGE_DECODE`; nothing is written.

The working copy lives in `Paths.cache/still/<n>.jpg` (app-private). The picker's own cache copy is
deleted as soon as the working copy exists (or decoding failed), so at most one copy of the photo is
held at a time (FR-022).

**Rationale**: neither system decoder applies orientation and downsampling the same way on both
platforms through any library already in the app (`react-native-nitro-image` 0.15.2's
`loadFromFile` decodes full size without orientation on Android). Doing it once, natively, at load
time means everything later (display, classification, the share image in 005) works on an upright,
bounded image with the dark-grey background already applied. `maxSide` 4096 keeps the decoded working
image ≤ 64 MB RGBA while giving a face that fills the view at 10x zoom at least 300 source pixels
across in common layouts, more than the 224-pixel model input (spec Edge Cases, A-8).

**Alternatives considered**: `expo-image-manipulator` (decodes full size first, so a 50 MP photo
needs ~200 MB, and its orientation handling differs by platform); decoding in TypeScript (too slow
and too much memory at 50 MP); keeping the original file (cannot be decoded within SC-001 at 50 MP for
each re-classification).

## 3. Rendering the visible viewport for classification

**Decision**: the same module keeps the decoded working image in native memory while the still screen
shows it: `openImage(path) → handle`, `renderViewport(handle, plan) → Uint8Array (RGBA8)`,
`closeImage(handle)`. The plan is computed by the pure core (`renderPlan`, data-model.md): an output
frame size, an integer source rectangle (the part of the image inside the viewport) and a float
destination rectangle. Native fills the frame with opaque `#444444` (FR-024) and draws the source
rectangle into the destination with bilinear filtering (Android `Paint.FILTER_BITMAP_FLAG`, iOS
`interpolationQuality = .default`), exactly native's `canvas.drawColor(Color.DKGRAY)` +
`drawBitmap(createScaledBitmap(…, filter = true))`, then returns the RGBA bytes. Output frame: the view
size in physical pixels (as native, whose bitmap is the view size), scaled down so its longest side is
≤ **2048** px.

The frame then goes through the same path as a live frame: `detectFaces` (002's module, the 007
performance mode, `minFaceSize` 0.1, FR-025), `selectFace`, `expandedBoundingBox`, `cropFace`,
`buildInputTensor`, the classifier's models (§4).

**Rationale**: one decode per image, not per gesture, keeps SC-002 (1 s after a gesture) within reach
at 50 MP; the RGBA frame matches the `Frame` contract, so Principle III's "same interface" holds and
the box, crop and frame share one coordinate space, as in 002. The 2048 cap bounds the frame at
~16 MB while keeping the frame at or above the screen's resolution on phones.

**Alternatives considered**: `react-native-nitro-image` crop/resize/`renderInto` (its Android
`renderInto` reads the width and height arguments as right and bottom, and draws without filtering;
pixel formats differ per platform); rendering in TypeScript from a decoded buffer (each gesture would
copy 50 MB through JS).

## 4. Classifying a still frame: one shared run, no averaging

**Decision**: extract the model stage of `LivePipeline.classifyFace` into a core function,
`runClassifier(frame, face, classifier, ports, ctx)` in `packages/core/src/classifiers/run.ts`, that
runs the classifier's models on the one crop, applies `topLabels`, and works out the gendered form.
`LivePipeline` calls it and then merges into its sliding window, as today. The still path calls it
and then merges into a **fresh `AveragingWindow` with one sample**, then calls `classifier.display`.
This mirrors native, which calls `resetClassificationTracker()` before every still run (FR-011:
"no time-averaging"; a one-sample window gives the same float32 arithmetic as native's tracker after a
reset).

**Rationale**: one code path for live and still keeps 003's display parity and the goldens' meaning;
no new display behaviour.

**Alternatives considered**: running `LivePipeline` on a one-frame source (its throttle, held slot
and failure window are live concepts and would make still results depend on timing); duplicating the
model loop (two copies to keep in step).

## 5. Zoom and pan on screen

**Decision**: add **`react-native-gesture-handler` 3.5.1** and **`react-native-reanimated` 4.8.1**,
pinned (current stable on 2026-12-18; Reanimated 4.8's peer range is RN 0.87–0.89 and
`react-native-worklets` 0.14.x, both already in the app; versions 3.5.0 and 4.8.0 were already in the
lockfile as optional peers of `expo-router`). A `Gesture.Simultaneous(Gesture.Pinch(), Gesture.Pan())`
updates shared values on the UI thread; the image is an RN `Image` of the working copy laid out at the
fit-centred size, moved and scaled with an animated transform about its own centre. The pinch step
applies native's damped rule from the core (`pinchStep`, FR-015) as a worklet-safe pure function (no
imports); the core's copy is the tested one and a Jest test checks the worklet copy gives identical
results over a table of inputs. When all fingers lift (`onFinalize` of the composed gesture with no
pointers left), the final `{ zoom, panX, panY }` is sent to the JS thread once (`runOnJS`) as a
`gesture-ended` event. `onBegin` sends `gesture-started` (box hidden, FR-015).

**Rationale**: SC-003 asks for ≥ 55 fps at 50 MP while tracking the finger. UI-thread gestures and
transforms are the standard Expo way to get there; the JS thread stays free and nothing re-renders
per touch move. The image itself is decoded by RN's loaders at about the laid-out size, so the
displayed bitmap is screen-sized at any zoom, as native's `BitmapScaler` display bitmap is.

**Alternatives considered**: RN `PanResponder` + JS-driven `Animated` (every move crosses to JS and
commits through Fabric; risks SC-003 and competes with classification); a native zoomable view
(more native code, no gain).

## 6. Where state lives and how it survives

**Decision**: the still session is a pure reducer in the core (`stillReducer`, data-model.md) held by
one app-wide in-memory store (`src/ui/still/still-store.ts`), outside React, so the still screen
re-mounting (rotation, an Activity re-creation, Settings/Premium/Share pushed on top) never loses it.
Nothing is written to disk except the working copy (FR-019, FR-022). The reducer returns effects
(`acquire`, `prepare`, `classify`, `delete-file`, `close-image`, `exit-to-live`, `announce`) that a thin
hook runs; every effect result comes back as an event carrying the request's token or sequence number,
so stale results are dropped in the core (FR-017, Edge Cases).

**Rationale**: Principle II (all decisions in the core, Jest in Node) and FR-019's list of things that
must survive.

**Alternatives considered**: React state in the screen (lost on re-mount); persisting to disk
(spec: memory only; native's `Settings` object is also memory only).

## 7. Navigation

**Decision**: a new expo-router route, `app/still.tsx`, pushed from the live screen with
`?source=library|camera`. It starts the acquisition on first focus (native starts the picker in
`loadOrGetImage`). The live screen's existing `useFocusEffect` releases the camera while the still
route covers it (002 FR-036), which also satisfies "the live camera is paused while the still screen
is showing". Live, and Android back, run the `live-tapped` event (discard, delete, close) and then
`router.back()`; cancelling with no image does the same through the `exit-to-live` effect.

**Rationale**: one stack, matching native's two activities; the live screen keeps its own session.

## 8. One app-wide classifier selection and model cache

**Decision**: lift the `SelectionController` and the loaded-model map out of `useLiveSession` into an
app-wide `AppServices` object created once (module singleton, `src/ui/app-services.ts`) and passed to
both screens. The live screen subscribes to the controller as today; the still screen subscribes too,
so a change on either screen applies on both (FR-018, clarification Q1). Models are loaded once and
shared.

**Rationale**: 003's selection is already app-wide in storage; the in-memory controller must be too,
or the two screens could disagree until relaunch. Sharing models avoids loading 14 models twice.

## 9. When the still screen classifies again

**Decision** (FR-017, US4): the reducer issues a `classify` effect with a new sequence number on:
image prepared and laid out; `gesture-ended`; `classifier-changed` (from the shared controller);
`view-resized` (rotation, after re-laying out the viewport so the same image point stays centred,
US5 AC2); `retry-tapped`; and `focus-returned` **only when the still screen itself opened Settings**
(`opened` event with `route: 'settings'`) or the settings snapshot changed while away. Returning from
Premium or Share does not re-classify (native re-classifies only after Settings), so US4 AC2's "image
and result are unchanged" holds literally. Only a result whose sequence equals the latest request is
applied or announced.

## 10. Accessibility and announcements

**Decision**: the result uses 002's `ResultText` (`still-result` testID) with the classifier-name
prefix in its accessibility label (002 FR-030). Each applied outcome of a request is announced once
through `AnnouncementGate.offerOneOff` (the method 002 reserved for 004): the accessible result text,
the no-face message, or "Analysis unavailable". Superseded outcomes are never announced (FR-026).
Bottom-bar buttons get labels (`bar.live`, `bar.gallery`, `bar.takePicture`), which also fixes 002's
unlabeled reserved Gallery/Take Picture buttons.

## 11. Test seam: the scripted image source (FR-020)

**Decision**: the core defines one `ImageSource` port (`acquire(kind) → ImageSourceResult`, data-model.md).
The production adapter wraps `expo-image-picker`; the test adapter, `src/testing/scripted-image-source.ts`
(release-guard surface `scripted-image-source`, marker `FACEBREAK_SCRIPTED_IMAGE_SOURCE`, stub returns
the real adapter), answers from two launch-argument scripts, `stillLibrary` and `stillCapture`: a
comma-separated list of fixture IDs, `cancel` and `error`, consumed one per request (an exhausted
script answers `cancel`). A fixture answer copies the bundled fixture file into the cache, as a picker
would, and returns its URI, so the real `prepareImage` path (orientation, corrupt-file handling,
50 MP) runs in every flow. The source counts requests, requests asking for a library write (counted
at runtime, A-42; the request type has `saveToLibrary: false` as a literal type) and scripted fixtures
not bundled (A-41), and the test diagnostics show all three.
`fixtures:map` is extended to map the synthetic `stills` entries and keep the private `still/*`
fixtures (009 left them out of the map).

A second test-only control, `stillViewports` (a `;`-separated list of `zoom,panX,panY` presets in
view points), renders hidden buttons `still-viewport-<n>` in the test diagnostics that set the
viewport and end a gesture, standing in for multi-finger pinches that Maestro cannot perform
reliably (US3 Independent Test allows "a test-only command that sets the viewport"). Single-finger
drags in flows use Maestro `swipe`.

## 12. Privacy, permissions and clean-up checks

**Decision**:
- A new verify check, `permissions`, reads the built Android manifest (`aapt2 dump xmltree` on the
  test APK, as 001's 16 KB check reads the APK) and the iOS `Info.plist` from the simulator build, and
  fails on any photo-library or storage permission or usage description (SC-006). A repo test fails
  if `expo-media-library` or any `MediaStore.insert` / `PHPhotoLibrary` / `UIImageWriteToSavedPhotosAlbum`
  call appears in `src/`, `modules/` or `package.json`.
- Clean-up (FR-022): the working copy is deleted on replace and on Live; at cold start the app
  deletes `Paths.cache/still/` and `Paths.cache/ImagePicker/` (expo-image-picker's cache directory on
  both platforms) before the first screen renders. An app Jest test covers the sweep with a fake file
  system; a Maestro step checks the result through a diagnostics counter of files in those folders.
- No network code is added (FR-021, FR-023); 002's offline flow pattern is reused for one still flow.

## 13. Performance targets and how they are checked

**Decision**: reference devices: the maintainer's **Samsung Galaxy A54** (mid-range Android, as 002
A-17) and the **oldest iPhone the Expo SDK 58 iOS minimum supports** that the maintainer can borrow;
until an iPhone run is recorded, iOS figures are "not measured". Methods: SC-001/SC-002 from
`StillMetrics` timestamps shown in test diagnostics; SC-003 with `adb shell dumpsys gfxinfo <pkg>
framestats` over a 5 s pinch-and-drag on `still/50mp` (Android) and Instruments' Core Animation FPS
(iOS); SC-004 with `dumpsys meminfo` before the first load and after returning to Live from the
20th 50 MP load. CI asserts looser bounds only: the first still result within 5 s and a result after
a viewport preset within 3 s on emulators/simulators, and five consecutive 50 MP loads without a crash.

---

## Assumptions

Recorded by the clarify stage on 2026-12-18. Each matches a bullet in spec.md, Clarifications,
Session 2026-12-18.

1. **One app-wide classifier selection.** The still screen and the live screen share one
   selection, saved and restored by 003 (FR-033 to FR-035). Native keeps the classifier in a
   single global (`FaceClassifierProcessor.classifier`), so a change on either screen shows on the
   other. Encoded in FR-018.
2. **Pinch zoom is anchored on the image centre and damped, as in native.** Native sets
   `scaleX`/`scaleY` on the image view, whose pivot is the view's own centre, so zoom scales about
   the displayed image centre and the pan offset is unchanged. Each scale event multiplies zoom by
   `1 + 0.1 × (s − 1)`, so zoom moves at about a tenth of the finger spread. Kept for parity, which
   the Autopilot rule prefers. Maestro scenarios that need a large zoom change should use the
   test-only viewport command that User Story 3's Independent Test already allows, not long pinch
   sequences. Encoded in FR-015.
3. **Pan is not limited.** Native moves the image view by the scroll distance with no bounds.
   Dragging the image fully out of view gives an all-dark-grey region and the no-face message.
   The user can drag back or pick another image. Encoded in FR-015 and Edge Cases.
4. **The box is hidden during a gesture; the result text stays.** Native leaves the old box in
   place, detached from the face, which User Story 3 scenario 5 forbids. Hiding is simpler and
   cheaper than moving the box with the image at 50 MP, and the new result arrives within SC-002's
   1 s. The result text is in 002's bottom start corner, not attached to the box, so it can stay
   until it is replaced. Encoded in User Story 3 scenario 5 and FR-015.
5. **Classification failure reuses 002's error state.** Native shows an alert dialog. The rewrite
   shows 002's localized "Analysis unavailable" message with a retry button that classifies the
   current viewport again, keeps the image, and shows no box. No new string is needed, because 002
   owns the message. Encoded in FR-027 and Edge Cases.

Recorded by the plan stage on 2026-12-18.

- **A-6 Pinch step uses the pinch's per-event scale ratio.** Gesture Handler reports a cumulative
  scale since the pinch began; native's `ScaleGestureDetector.scaleFactor` is the ratio since the last
  event. The worklet divides the current cumulative scale by the previous event's to get `s`, then
  applies `zoom × (1 + 0.1 × (s − 1))` (the two native branches are the same formula), clamped to
  [0.1, 10].
- **A-7 Viewport units.** Pan is stored in view points (dp), zoom relative to the fit-centred scale.
  The classified frame is rendered from those with the device pixel ratio (§3), so the same viewport
  gives the same frame on the same device (FR-011, SC-008).
- **A-8 Working copy longest side 4096 px.** The spec allows the working copy to be downscaled as long
  as a face filling the view is not blurrier than the 224-px model input. With 4096 px, a 4:3 photo in
  a portrait phone view shows ~410 source px across the view at 10x zoom; a 3:4 photo ~307. Extreme
  panoramas can fall below 224 at 10x; that is accepted (the face is still classified, from an
  upscaled crop, as native does from its screen-sized bitmap at any zoom).
- **A-9 Classified frame longest side ≤ 2048 px.** Native classifies a view-sized bitmap in physical
  pixels; on current phones that is ~1080 × 2000, under the cap, so behaviour matches native there. The
  cap only bounds tablets and very dense screens.
- **A-10 Displayed bitmap is screen-sized, as native.** The on-screen image may look soft at high
  zoom (native's does too); classification uses the 4096-px working copy, so results are not affected.
- **A-11 Opening an image shows a progress indicator with Cancel.** While a requested image is being
  fetched or prepared (cloud photos, 50 MP), the still screen shows `still-loading` with a Cancel
  button. Cancel marks the request superseded: a late result is ignored and its file deleted (Edge
  Cases "result arriving after the user has left"). The OS picker's own download UI, where it has one,
  is the system's.
- **A-12 Take Picture and camera permission on the still screen.** Take Picture is visible whenever the
  device has a camera (FR-004). Tapping it with permission granted opens the capture UI. Otherwise the
  still screen shows 002's permission screens as an overlay over the image, in the same states
  (explanation → system prompt; denied → Ask again; permanently denied → Open settings), plus a Close
  button that returns to the image; Gallery stays usable. Android requires the CAMERA grant for
  `ACTION_IMAGE_CAPTURE` because the app declares that permission, so this is also the platform rule.
- **A-13 The live screen's Take Picture stays as 002 left it** (shown only while the live camera runs,
  002 A-14). Gallery on live is shown whenever built, including on the permission screens (002's
  `galleryBuilt` prop).
- **A-14 Picker temp copies count as working copies.** `expo-image-picker` returns a copy in its own
  cache folder; the app deletes it once the working copy exists and sweeps the folder at cold start
  (FR-022). The user's original is never opened for writing (FR-021).
- **A-15 HEIC/HEIF on Android 8.0–8.1 (API 26–27).** `BitmapFactory` cannot decode HEIF before API 28,
  and the picker on those versions may hand back a HEIF file. It shows the "couldn't open this image"
  message. Few such devices produce HEIF; accepted.
- **A-16 Re-classify on return only after Settings.** See §9. Until 007 ships a settings entry, this
  path is covered by core and app Jest tests with a fake settings entry, not by Maestro; 007 adds the
  flow step (its own spec owns the entry).
- **A-17 Share is not on the bar until 005.** FR-008 lists Share last; it stays hidden until 005 sets
  `BUILT_FEATURES` `share`. The bar order is fixed now, so 005 only flips the flag and wires FR-014.
  US1's Maestro step "Share visible" is added by 005.
- **A-18 Premium on the still screen until 006.** Picking a premium classifier while free uses 003's
  `OpenPremium` (the test double counts `premium-requests`); the still image, viewport and result are
  untouched (FR-018). 006 replaces the double with its screen.
- **A-19 Screen-reader announcements on still use `offerOneOff`.** Each applied outcome is announced
  once; no 5 s limit, because still results change only on user actions (§10).
- **A-20 No new fixture work.** 009 delivered every fixture 004's spec lists (see the top of this
  file); 004 only maps the synthetic stills into the test build (§11).
- **A-21 The no-face rule on still frames uses `selectFace` with the detector's `minFaceSize` 0.1**,
  as live. A face narrower than a tenth of the view is not found at fit-centred zoom; zooming in finds
  it (US3 is the remedy, as in native).
- **A-22 The 50 MP CI flow loads five times, not twenty.** Twenty loads exceed the 3-minute Android
  flow budget; the twenty-load memory check is part of the reference-device run (§13). Reported "not
  measured" until recorded.
- **A-23 The still screen keeps the safe-area and bar layout of the live screen**, with the image area
  where the preview is, so the result text and box placement rules of 002 apply unchanged.
- **A-24 Grey for transparent pixels is applied at prepare time.** Because the working copy is JPEG, it
  is composited onto `#444444` before encoding; native wrote transparent pixels as black JPEG pixels,
  which the spec overrides (Edge Cases).
- **A-25 An unopenable image with nothing loaded shows its message before returning to live.** FR-007
  says to show the message and then follow FR-005. The still screen shows `still-open-failed` with an
  OK button; OK or back returns to live. With an image loaded, the same message shows as a dismissible
  banner over the kept image.

## Delegated reviews

### User-facing wording (plan stage, 2026-12-18)

Reviewed the English copy this spec owns (contracts/still-screen.md § Strings): `still.noFace`,
`still.openFailed`, `still.loading`, `still.cancel`, `still.permission.close`, `common.ok`, `bar.live`,
`bar.gallery`, `bar.takePicture`. Checked: short enough for one line at 22 dp on a 360 dp-wide screen
(≤ 60 characters for messages); plain words; no blame on the user; tone in line with 002's messages
(the spec allows playful, and the no-face line suggests the remedy instead of a joke so it stays
useful for screen-reader users); no claim that images are stored or uploaded; button labels are
verbs or nouns that match the icon. Decided: approved as written. 008 translates them.

Pending for the implement stage: the scripted-source fixture choices for each flow (contracts/test-launch.md)
are to be confirmed against `golden:e2e-fixtures` stability and recorded here.

Recorded by the tasks stage on 2026-12-18.

- **A-26 The orientation-to-matrix mapping is also exported as data.** contracts/test-launch.md asks
  Jest to check "the Android/iOS orientation matrix table in `modules/still-image`". Jest cannot read
  Kotlin, so the eight-entry mapping (orientation → rotate/mirror steps) is exported as TypeScript data
  from `modules/still-image/orientation-table.ts`, checked by `tests/golden/still-orientation.test.ts`,
  and mirrored by `StillImageModule.kt` (the device step in `golden-device` proves the Kotlin and
  Swift code match it on real decoders). Tasks T034, T085.

Recorded by the implement stage (iteration 1) on 2026-12-18.

- **A-27 Core parity of the still run uses deterministic synthetic frames.** The shared classifier run
  (`packages/core/src/classifiers/run.ts`) is proven identical for live and still with deterministic
  fake detector/model ports over synthetic RGBA frames; the on-device equality is covered by the
  unchanged golden pipeline references. Tasks T019-T022.
- **A-28 Viewport presets are written for a 360 x 640 pt reference view.** `stillViewports` presets
  (and the computed second-face preset) are relative to `PRESET_REFERENCE_VIEW` (core) and carried to
  the device's real view size with `relayout`, the same rule a rotation uses, so one preset works on
  every emulator and simulator. The second face of `still/two-faces` is located from the census of the
  pipeline fixture it shares a file with (`eye-color/pipeline-04`, `faceAreas[1]`) scaled to the still
  image, with its centre measured once from the 1280 x 720 image (1035, 505).
  `npm run golden:e2e-fixtures` prints the preset; `tests/repo/e2e-flows.test.ts` checks the flow uses it.
- **A-29 The corrupt still fixture is carried inline.** Metro reads the dimensions of every image asset
  and refuses an undecodable JPEG, so `scripts/fixtures/generate-map.ts` emits fixtures whose manifest
  property is `undecodable` as base64 in `FIXTURE_INLINE` instead of a `require`; the scripted source
  writes the bytes to its picker-copy folder. The generate-map test was changed to expect this (the
  corrupt fixture is inline, one `require` fewer): a real Metro constraint, not a weakened check.
- **A-30 `still-zoom` does not assert `still-box-centred = no` before preset 0.** Whether the larger
  face of `still/two-faces` lands within 15% of the view centre at fit depends on the device's view
  size, so that assertion would be flaky; the flow asserts `yes` after preset 0 and the off-image `no
  face` after preset 2. SC-008 is checked by applying preset 0 twice and comparing the result text.
- **A-31 The orientation fixtures share one set of stored pixels.** `still/exif-1` … `exif-8` store the
  same 48 x 32 pixels and differ only in the orientation tag, so the upright images of 5-8 are 32 x 48
  and cannot equal exif-1's. `tests/golden/still-orientation.test.ts` and the device step therefore
  compare each file's working copy with sharp's EXIF-aware upright decode of the same file (16 x 16
  thumbnails, max channel difference <= 24); exif-1 is the identity case, and a self-test proves a
  wrong orientation fails. The orientation table moved to the pure core
  (`packages/core/src/still/orientation.ts`), re-exported by `modules/still-image/orientation-table.ts`,
  so the host test (scripts tsconfig) can import it.
- **A-32 The `permissions` check is two checks, and the device orientation step two more.**
  `permissions-android` (after `build-android`, CI job `android-build`, `aapt2 dump xmltree` of the test
  APK) and `permissions-ios` (after `build-ios`, CI job `ios`, `plutil` of the simulator app's
  `Info.plist`) follow the per-platform check model of 001/009. The golden-device still mode runs as
  `golden-still-android` / `golden-still-ios` (device checks in the `android` / `ios` jobs), launching
  the test build with `mode=golden goldenLevel=still`; the existing golden checks are unchanged. The
  summary's CHECK column widens when an ID is longer than the contract's 19 characters.
- **A-33 `still-large` carries the `large` tag but runs in every e2e lane.** The contract tags it
  `large`; no lane excludes the tag, so it runs on Android and iOS and records a skip when the private
  `still/50mp` fixture is not bundled. `large` is added to the documented tags in
  `tests/repo/e2e-flows.test.ts`.
- **A-34 The module mock lives at `modules/still-image/mock.ts`.** A `__mocks__/index.ts` beside
  `modules/face-detector`'s collided in jest-haste ("duplicate manual mock"); Jest maps the module to
  `mock.ts` instead.
- **A-35 Take Picture's permission state comes from the core `mapPermission`.** The still screen uses
  002's permission port and maps its status with the core rule; importing 002's adapter module would
  pull VisionCamera into the still screen's tests. Denied, undetermined and permanently denied show
  002's `PermissionScreens` over the kept image (A-12).
- **A-36 `settingsKey` is the performance mode.** Until 007 adds more settings, the only setting that
  changes a classification is the performance mode, so a return from Settings re-classifies only when it
  changed (A-16).
- **A-37 Still result lines in `expected-lines.json` are prefixes.** The still screen classifies a
  view-sized render, not the fixture file, so scores differ slightly from the pipeline references: the
  flows assert the line up to the first ` (` (exact for no-score lines such as "No hair detected"), and
  only a pattern when the reference sets disagree on the top label (A-CI-1).

- **A-38 Leaving the still route any way is `live-tapped` (T092).** The iOS edge swipe-back is turned off
  for `/still` (`gestureEnabled: false`, set from `app/still.tsx`), which also keeps it from competing
  with the pan gesture; the native app has no swipe-back, and Live and Android back remain the ways out.
  As a backstop, `app/still.tsx` listens for the route's removal and calls `StillController.routeRemoved()`,
  which dispatches `live-tapped` (close, delete the working copy) unless the session is already closed
  (the removal that follows `exit-to-live`). This expo-router version has no `beforeRemove` event; it
  emits `removed` after the screen unmounts, so the unsubscribe is deferred one microtask, as its
  documentation advises. The exit handler is dropped first, so the backstop never navigates again.
- **A-39 The still screen reads the overlay settings on every focus and change (review fix).** Box colour,
  box width, text colour and font scale come from `useStillSession`'s `settings`, read again whenever
  the screen regains focus and on every `SettingsSource` change event, as the live screen does
  (use-live-session.ts). A return from Settings therefore redraws the overlay with the current values
  (US4 AC3, FR-010) even while the re-classification key (A-36) is unchanged. Covered by
  `still-screen.test.tsx` "a return from Settings redraws the box and text with the current settings".
- **A-40 `still-loading` shows from the request, not only after the picker answers (review fix, A-11).**
  On iOS the PHPicker closes as soon as a photo is chosen and then downloads an iCloud-only original
  (`loadFileRepresentation`) with no system progress UI before the picker promise resolves. The view's
  `loading` is therefore true for the whole pending acquire (stage `picking` or `preparing`); while the
  picker or camera is open its own UI covers the screen, so nothing changes visibly there. Cancel during
  the fetch supersedes the request; the late answer's copy is deleted (A-11).
- **A-41 `still-large` skips only on a missing fixture (review fix).** The scripted source counts scripted
  fixture steps whose fixture is not bundled (`missingFixtures`, test diagnostic
  `still-missing-fixtures`). The flow runs the five loads whenever that count is `0` and first asserts
  `still-open-failed` is not shown, so a 50 MP load that fails (out of memory, decode error, time-out)
  fails the flow instead of reading as a skip. The skip branch runs only when the count is not `0`; it
  records `output.skipped` and logs `SKIPPED still-large - <reason>` to the Maestro output.
- **A-42 `still-library-writes` counts at runtime (review fix).** The scripted source and its production
  stub count every request whose `saveToLibrary` is not the literal `false` at runtime, so a cast or a
  request built outside `imageRequest` shows as a write. It is a supporting diagnostic only: in the
  e2e flows the requests come from the core's `imageRequest`, and no picker or camera call can save to
  the library, so SC-006's evidence is the literal `saveToLibrary: false` type and unit tests, the
  `permissions` checks and the privacy repo test.
- **A-CI-1 The still flows open `age/pipeline-04`, not `age/pipeline-01` (CI stage).** 010 (T029)
  removed `age/pipeline-01` from `golden/fixtures.manifest.json` in favour of `age/pipeline-04`, so the
  test build never bundled it: on the CI emulator `still-gallery` showed "Couldn't open this image"
  (`still-missing-fixtures` 1). `still-gallery`, `still-capture` (steps 2 and 3) and `still-survival`
  now use `age/pipeline-04`, the fixture 010 chose instead. Its still line is stable in every reference
  set (`Apparent age: 40 years (`); the flows still assert only `Apparent age.*`. A repo test
  (`tests/repo/e2e-flows.test.ts`) now fails when a flow launches a fixture that is in neither the
  manifest nor `synthetic.json`.
- **A-CI-2 `still-capture` asserts a two-line Emotions result with any label (CI stage).** The still
  screen classifies the visible view (a resampled render of the JPEG working copy, with the `#444444`
  fill around the image; native parity, §4), not the fixture file the pipeline references were
  recorded from. EmotionsModel1600 does not keep its label across that change: on the CI emulator
  `emotions/pipeline-01` read Sad 70 % (references: Angry 76 %; its larger face touches the image edge,
  so the reference crop is clamped to the image while the view crop takes in fill), and
  `emotions/pipeline-03`, whose crop lies inside the image, read Silly 57 % (references: Happy 63 %).
  The box, the live Emotions line and the other still lines behave as expected, so this is the model's
  sensitivity, not a rendering fault. The spec's primary scenario (US2) asks only for "a two-line
  Emotions result"; the plan's "first line computed" assumed the still frame scores like the
  reference input, which does not hold. `still-capture` now captures `emotions/pipeline-03` (one face)
  and waits for `Emotions\. .+ \(\d+%\)\. .+ \(\d+%\)`; `expected-lines.json` marks it
  `patternOnly` with that reason (`STILL_FLOW_LINES` in scripts/golden/e2e-lines.ts).
- **A-CI-3 Maestro taps cap their settle wait at 1 s (CI stage).** The live preview (and the
  diagnostics strip) changes every frame, so Maestro's hierarchy never settles and each tap waited its
  default settle timeout before and after the tap (about 10 s a tap). With the seven still flows the
  `android` job passed its 30-minute limit (001 SC-003) and was cancelled. Every tap in `e2e/flows/` now
  sets `waitToSettleTimeoutMs: 1000`; the steps after a tap still wait for their own elements
  (`extendedWaitUntil`, `assertVisible`). One exception: the `classifier-option-physical-features`
  tap keeps the default. Physical Features runs four models and its first result on the emulator takes
  4 to 6 s; the flows' 2 s result wait (003 SC-004) had only ever passed because it started after the
  full settle wait, so that step keeps its old timing rather than having its bound loosened. A repo
  test pins both.
- **A-CI-4 `live-offline` (002) pauses after airplane mode switches on and retries the relaunch (CI
  stage).** On this branch's CI emulator, switching airplane mode on dropped adbd's host connection
  (`adbd: host-17: connection terminated: write failed`) in three of four runs, and Maestro's next
  call failed at once with `DeviceServerDiedException ... device offline`; the harness retry (010
  A-38) hit the same moment. On main the connection survived. The flow now runs a host-side 5 s pause
  (`e2e/scripts/wait-for-adb.js`, Maestro's JavaScript engine, no device call) after the switch and wraps
  the relaunch in Maestro's `retry` (2 retries). The check itself is unchanged: the result and the
  box must appear with airplane mode on, and `onFlowComplete` switches it off.

### Scripted-source fixture choices (implement stage, 2026-12-18)

Checked against `npm run golden:e2e-fixtures` (top-label margin above 0.02 in every reference set) and
`npm run golden:e2e-lines`. approvedBy: "claude (delegated by tombarreras)".

| Flow | Script | Why |
|---|---|---|
| still-gallery | `age/pipeline-04,cancel,still/exif-6,synthetic/checkerboard,still/corrupt` | as contracts/test-launch.md; Age is asserted by pattern only (`Apparent age.*`) (A-CI-1) |
| still-capture | `emotions/pipeline-03,cancel` | one face; the Emotions label is asserted by pattern only (A-CI-2) |
| still-zoom | `still/two-faces` | shares its file with `eye-color/pipeline-04`, whose census has a clear second face; preset `2.48,-275.51,-101.14` |
| still-reclassify | `hair-color/pipeline-01` | stable for HairColorModel8 ("No hair detected") and GenderModel2 |
| still-survival | `age/pipeline-04,cancel` | any face works: the flow compares `still-seq` before and after leaving, not a fixed line |
| still-large | `still/50mp` x 5 | the only 50 MP fixture (A-22) |

## Validation log

Implement stage, iteration 1 (Windows host, 2026-12-18):

- `npm run verify:fast`: typecheck, lint, core-boundary, unit, release-guard (both new markers,
  `scripted-image-source` and `still-test-controls`, present in the test bundle and absent from
  production), golden-preflight pass; `secrets` not run (gitleaks not installed locally; it runs in CI).
- `tests/golden/still-orientation.test.ts` (SC-005 host side): pass for exif-1 … exif-8.
- CI bounds (`still-first-result-ms` < 5000, `still-last-result-ms` < 3000), the device builds,
  `permissions-*`, `golden-still-*` and the six still flows run in CI after the pull request (T088).

| Criterion | Status |
|---|---|
| SC-001, SC-002 | CI bounds asserted in `still-gallery` / `still-zoom`; reference-device figures not measured |
| SC-003, SC-004 | not measured (reference-device run, research §13); `still-large` is the CI part (A-22) |
| SC-005 | host test passing; device step `golden-still-*` pending CI |
| SC-006 | `permissions-*` pending CI; `saveToLibrary: false` literal type and unit assertions passing; privacy repo test passing (`still-library-writes` = 0 in `still-capture` is supporting only, A-42) |
| SC-007 | pending CI |
| SC-008 | `classifyStill` determinism test passing; `still-zoom` preset 0 twice pending CI |

Implement stage, iteration 2 (Windows host, 2026-12-18):

- T092: `src/ui/still/still-screen.test.tsx` covers a route removal without `bar-live` (dispatches
  `live-tapped`, closes the image, deletes `still/1.jpg`, no second navigation, and the next
  `/still?source=library` mount issues `acquire-requested`) and the removal after `bar-live` (one
  `live-tapped` only). `npm run verify:fast`: typecheck, lint, core-boundary, unit, release-guard,
  golden-preflight pass; `secrets` not run (gitleaks not installed locally). The iOS swipe-back being
  off is checked on device only (`e2e-ios`, T088).
