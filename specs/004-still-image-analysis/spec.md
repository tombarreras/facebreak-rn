# Feature Specification: Still-Image Analysis

**Feature Branch**: `004-still-image-analysis`

**Created**: 2026-11-25

**Status**: Draft

**Input**: User description: "Choose a photo from the library, or take a photo, then classify it. The still screen and its bottom bar; returning to live. EXIF orientation; cancel behaviour. Pinch-zoom 0.1x-10x and pan, with re-classification of the visible region when a drag ends (and the dark-grey fill outside the image). Re-classify on classifier change and on return from settings. State survival when leaving and returning. No-face and multi-face handling (mirror 002's single-face rule). Large-image performance targets. Keep photos on-device; do not save camera captures to the gallery. Testable without a real photo library or camera."

## Overview

Native FaceBreak lets users classify a still photo as well as the live camera
(native-app-inventory §3). A user picks an image from their library, or takes a picture, and sees
the same box-and-text overlay as the live screen. They can zoom and pan to pick out a face in a
group shot or a distant face, and the visible area is classified again when the gesture ends.

This spec covers getting an image in, showing it, the still screen's controls, zoom and pan,
when re-classification happens, and keeping the image while the user is away. It does **not**
cover the following, which other specs own:

| Concern | Owner |
|---|---|
| Live camera, face detection, face-selection rule, overlay drawing, camera permission | 002 |
| Classifier models, display rules, label text, golden tests | 003 |
| What Share produces and how it is sent | 005 |
| Premium gating of Ancestry and Character Flaws, the Premium screen | 006 |
| Settings values (overlay colour, size, performance mode), the privacy notice | 007 |
| Translated copy for every string this feature adds | 008 |
| The verification gate, the fake-camera/fixture harness, Maestro on both platforms | 001 |

### Native behaviour being matched (inventory §3)

- Entry from the live screen's **Gallery** (image picker) and **Take Picture** (system camera)
  buttons.
- The still screen's bottom bar holds **Live, Gallery, Take Picture, the classifier picker and
  Share**.
- Cancelling the picker or camera with no image loaded closes the still screen.
- EXIF rotation is applied; the image is shown fit-centred.
- Same overlay as live; **no averaging**, so each run is one fresh classification.
- Pinch-zoom from 0.1x to 10x and drag to pan. When a drag ends, the visible area is classified
  again, with dark grey filling the parts of the view the image does not cover.
- Re-classifies when the classifier changes and on return from Settings.
- The image, zoom and pan survive leaving and returning, in memory only.

### Intentional differences from the native app

1. **Camera captures are not saved to the user's photo library** (accepted by the maintainer on
   2026-11-25 as a privacy improvement that overrides feature parity; the plan's Constitution Check
   records this as a justified exception). Native writes every Take
   Picture shot into the gallery, a side effect users don't expect and one that leaves face
   photos behind outside the app. The rewrite keeps the capture in app-private temporary storage
   only. A photo leaves the app only when the user explicitly shares a result (005), which fits
   the constitution's privacy rule. Because nothing is written to the library, the app needs no
   permission to write there.
2. **No photo-library permission is requested.** The rewrite uses the system photo picker, which
   gives the app only the image the user chooses and needs no library permission. Native asks for
   all permissions up front at launch with no explanation (inventory §2). Fewer prompts, less
   access, the same capability.
3. **"No face found" is said out loud on the still screen.** On live, native shows nothing when
   there is no face, and that's fine because the picture keeps changing. On a still image, a
   silent screen looks like a hang. The rewrite shows a short, localized no-face message and keeps
   the image on screen so the user can zoom or pick another one.
4. **Results can be read by screen readers and test automation.** Native draws results on a
   canvas that screen readers can't read (inventory §8). The rewrite makes the result lines
   available as text, using the same overlay mechanism as 002.
5. **Re-classification also follows a pinch.** Native re-classifies when the touch gesture ends.
   The rewrite states this outright for both pan and pinch, so that the visible area and the
   result always match once the user lets go.
6. **The temporary copy is cleaned up.** Native caches the image as a JPEG and never says when it
   is removed. The rewrite deletes its working copy when the image is replaced, when the user goes
   back to live, and at the next cold start.

## Clarifications

### Session 2026-12-18

Answered non-interactively under the constitution's Autopilot rule; each answer names its source.

- Q: Is the classifier chosen on the still screen the same app-wide selection as on the live screen, or a separate one? → A: One app-wide selection. Changing it on the still screen also changes it on live (and vice versa), and it is saved and restored as 003 FR-033 to FR-035 define. (answered from the native app, where `FaceClassifierProcessor.classifier` is a single global, and 003 FR-033)
- Q: Around which point does a pinch zoom the image, and how fast does zoom follow the fingers? → A: Zoom scales about the centre of the displayed image and leaves the pan offset unchanged; it is not anchored on the pinch point. Each pinch step changes zoom by one tenth of the pinch's own scale change (native damping), clamped to 0.1x–10x. (answered from the native app, `StillImageActivity.kt` `ScaleListener`, which sets `scaleX`/`scaleY` about the view's own centre with `1 ± 0.1 × (s − 1)` damping)
- Q: Is panning limited, or can the image be dragged fully out of view? → A: Panning is not limited, as in native. If the image is dragged fully out of view, the classified region is entirely dark grey, so the no-face message is shown; the user can drag back or pick another image. (answered from the native app, `PanListener.onScroll`, which moves the image without bounds)
- Q: During a pan or pinch, what happens to the face box and the result text? → A: The box is hidden from the moment a gesture starts until the new result arrives; the result text stays where it is (bottom start corner, 002) until the new result replaces it. (answered from the skill's recommended option; native leaves the old box in place, detached from the face, which User Story 3 scenario 5 rules out)
- Q: What does the still screen show when classifying the viewport fails (for example a model fails to run)? → A: The image stays on screen with no box, and the result is replaced by the same localized "Analysis unavailable" message as 002's classification error state, with a retry button that classifies the current viewport again. Any later successful classification (gesture end, classifier change, return from Settings) clears it. The app does not crash. (answered from 002's clarification of its classification error state; native shows an alert dialog)

## User Scenarios & Testing *(mandatory)*

All Maestro flows in this spec run against a test build in which the image source is scripted
(FR-020). No real photo library or camera is used, as Principles III and V require. Fixture
images come from the shared fixture set introduced by 001.

### User Story 1 - Classify a photo from the library (Priority: P1)

From the live screen, the user taps Gallery, chooses a photo, and lands on the still screen. The
photo is shown fit-centred and upright, with a box around the face and the current classifier's
result.

**Why this priority**: this is the core still-image journey and the MVP of the feature. Without
it, users who don't want to point a camera at someone, or who want to classify an existing photo,
cannot use the app.

**Independent Test**: in a test build, script the image source to return a single-face fixture
(for example `age/pipeline-01`), then tap Gallery. Check that the still screen shows the image,
the box, and result text matching the output that 003's rules give for that fixture and the
selected classifier. No real library is needed.

**Maestro primary scenario**: launch the test build → script the source to return
`age/pipeline-01` → tap Gallery → assert the still screen is visible, the Live, Gallery, Take
Picture, classifier picker and Share controls are visible, and a result line starting with the
localized "Apparent age" text is visible → tap Live → assert the live screen is visible.

**Acceptance Scenarios**:

1. **Given** the live screen with Age selected, **When** the user picks a photo with one face,
   **Then** the still screen shows the photo fit-centred, a box around the face, and the Age
   result for that face. There is no time-averaging.
2. **Given** a photo whose EXIF orientation tag says it is rotated or mirrored, **When** it is
   loaded, **Then** it is shown upright, and the box and result match the upright image.
3. **Given** the picker is open and no still image is loaded, **When** the user cancels, **Then**
   the user is back on the live screen and nothing has changed.
4. **Given** a still image is loaded, **When** the user opens Gallery again and cancels, **Then**
   the current image, zoom, pan and result are unchanged.
5. **Given** a still image is loaded, **When** the user picks a different photo, **Then** the new
   photo replaces the old one, zoom and pan reset to fit-centred, and the new photo is
   classified.
6. **Given** a photo with no detectable face, **When** it is loaded, **Then** the photo is shown
   with no box and a localized no-face message.
7. **Given** a photo with several faces, **When** it is loaded, **Then** exactly one face is boxed
   and classified, chosen by the same rule as live (002).
8. **Given** the still screen, **When** the user taps Live (or uses the system back action on
   Android), **Then** the live screen is shown and the live camera resumes.

---

### User Story 2 - Take a photo and classify it (Priority: P2)

The user taps Take Picture, takes a photo with the device's standard capture UI, and it is
classified on the still screen exactly as if it had been picked. The photo is **not** added to the
user's photo library.

**Why this priority**: this is a native entry point that users rely on. It ranks below picking
because it needs camera hardware and permission, and picking gives a full experience without
them.

**Independent Test**: in a test build, script the capture source to return a fixture, then tap
Take Picture. Check that the still screen classifies it as in Story 1, and that the scripted
source reports no write to the photo library.

**Maestro primary scenario**: launch the test build → script the capture source to return
`emotions/pipeline-01` → select Emotions → tap Take Picture → assert the still screen shows a
two-line Emotions result → assert no "saved to gallery" side effect was recorded by the test
source.

**Acceptance Scenarios**:

1. **Given** camera permission is granted, **When** the user takes a photo, **Then** it is shown
   and classified on the still screen.
2. **Given** a photo was just taken, **When** the user later opens their photo library outside
   FaceBreak, **Then** the photo is not there.
3. **Given** the capture UI is open and no still image is loaded, **When** the user cancels,
   **Then** the user is back on the live screen.
4. **Given** the device has no camera, **Then** Take Picture is not shown on the still screen, and
   Gallery still works.
5. **Given** camera permission has been denied, **When** the user looks at the still screen,
   **Then** Take Picture follows 002's handling of denied camera permission, and Gallery still
   works.

---

### User Story 3 - Zoom and pan to choose what is classified (Priority: P3)

On a group photo or a distant face, the user pinches to zoom and drags to pan. When they let go,
whatever is visible is classified again, so they can classify a face that isn't the one picked by
default.

**Why this priority**: this is the only way to choose a face in a multi-face photo, and it is
native behaviour. The basic journey works without it.

**Independent Test**: load a two-face fixture through the scripted source. Drive zoom and pan to
fixed values (gestures in Maestro, or a test-only command that sets the viewport). Check that the
classified region equals the visible viewport, that the dark-grey fill appears where the viewport
goes past the image edge, and that the result now describes the face that is centred in view.

**Maestro primary scenario**: load the two-face fixture → note the boxed face position → pinch
out and drag so that the other face fills the view → after releasing, assert the box is around the
newly visible face and the result has updated.

**Acceptance Scenarios**:

1. **Given** a still image at fit-centred, **When** the user pinches, **Then** zoom changes
   smoothly and is clamped between 0.1x and 10x of the fit-centred size.
2. **Given** a zoomed image, **When** the user drags, **Then** the image pans with the finger.
3. **Given** any pan or pinch gesture, **When** the user lifts all fingers, **Then** exactly the
   visible viewport is classified once more, and the result and box update.
4. **Given** the viewport extends past the image (for example, zoomed out below fit, or panned
   to an edge), **When** re-classification runs, **Then** the uncovered parts are filled with
   dark grey, both on screen and in the region sent for classification.
5. **Given** a gesture is in progress, **Then** no box is shown detached from its face: the box
   is hidden from the start of the gesture until the new result arrives, and the result text stays
   unchanged until it is replaced.
6. **Given** the user zooms in until no face is visible, **When** they release, **Then** the
   no-face message appears.

---

### User Story 4 - Re-classify on classifier change and after Settings (Priority: P4)

On the still screen, the user switches classifier, or visits Settings and comes back, and the
same visible area is classified again with the new classifier or settings.

**Why this priority**: trying several classifiers on one photo is the main way people explore the
app. It depends on Story 1.

**Independent Test**: load a fixture through the scripted source, then change the classifier.
Check that the result switches to the new classifier's output (from 003's rules) for the same
viewport. Then open Settings, change the overlay colour, return, and check that the overlay was
redrawn and the classification was run again.

**Maestro primary scenario**: load `hair-color/pipeline-01` → select Hair Color → assert a Hair
Color result → select Gender → assert a result with the Female and Male lines → open Settings →
go back → assert the still screen still shows the same image and a Gender result.

**Acceptance Scenarios**:

1. **Given** a loaded still image, **When** the user picks a different free classifier, **Then**
   the current viewport is classified with it and only its result is shown.
2. **Given** a free user, **When** they pick a premium classifier on the still screen, **Then**
   006's locked-classifier behaviour applies: the Premium screen opens and the current classifier
   stays selected. On return, the image and result are unchanged.
3. **Given** a loaded still image, **When** the user returns from Settings, **Then** the viewport
   is classified again and drawn with the current settings.

---

### User Story 5 - Keep the still image while away (Priority: P5)

The user switches to another app, gets a phone call, rotates the device, or opens Settings,
Premium or Share. When they come back, the same image is shown at the same zoom and pan, with its
result.

**Why this priority**: losing a carefully zoomed view is irritating, and native keeps it. It is
polish on top of Stories 1–4.

**Independent Test**: load a fixture, set a non-default viewport, send the app to the background
and bring it back (or rotate). Check that the image, viewport, classifier and result are
unchanged.

**Maestro primary scenario**: load a fixture → zoom in → press Home → relaunch the app from
the launcher → assert the still screen shows the same image with a result → open Settings →
back → assert the same.

**Acceptance Scenarios**:

1. **Given** a still image with a custom zoom and pan, **When** the app goes to the background
   and returns while the process is still alive, **Then** image, zoom, pan, classifier and result
   are unchanged.
2. **Given** the same state, **When** the device rotates, **Then** the image is kept and the same
   image area stays centred. The result is recomputed for the new viewport.
3. **Given** the operating system has ended the app's process while it was in the background,
   **When** the user relaunches, **Then** the app opens on the live screen, and no leftover copy
   of the photo remains in app storage.
4. **Given** the user tapped Live, **When** they later open Gallery again, **Then** no earlier
   image is restored. A Live tap discards the still image.

---

### Edge Cases

- **Unsupported, corrupt or zero-byte file**: a localized "couldn't open this image" message is
  shown. If an image was already loaded, it is kept; otherwise the user is returned to live.
- **Very large images** (for example 50 MP, or a 12,000 px edge): shown and classified within the
  SC targets, without running out of memory. The working copy may be downscaled for display, but
  the viewport crop for classification MUST keep enough detail that a face filling the view is
  not blurrier than it would be at the model's input size.
- **Very small images** (for example 64×64): shown upscaled; classified if a face is detected.
- **Formats**: JPEG, PNG, HEIC/HEIF and WebP MUST open. For animated images, the first frame is
  used.
- **All eight EXIF orientations**, including the mirrored ones, show upright. Images with no EXIF
  data are shown as stored.
- **Images in cloud-only storage** (for example an iCloud photo not on the device): the system
  picker fetches them. While it does, a progress indicator is shown, and it can be cancelled.
  Fetching is done by the operating system, not by FaceBreak. If the fetch fails, the
  unsupported-image message is shown.
- **A face cut off by the image edge, or by the viewport**: classified as long as it is
  detected; the dark-grey fill covers anything past the image edge.
- **A rapid series of gestures, or classifier changes**: only the latest viewport and classifier
  produce the visible result; out-of-date results are never shown over newer ones.
- **A picker or camera result arriving after the user has left the still screen**: it is ignored
  or applied consistently, and never crashes the app.
- **Image panned fully out of view**: panning is not limited (FR-015), so the classified region can
  be all dark grey; the no-face message is shown and the user can drag back.
- **Classification fails** (for example a model fails to run): the image stays, no box is shown,
  and 002's "Analysis unavailable" message with a retry button replaces the result (FR-027).
- **Grayscale or transparent images**: transparent areas are treated as dark grey, like the
  out-of-image fill.

## Requirements *(mandatory)*

### Functional Requirements

**Getting an image in**

- **FR-001**: Users MUST be able to start still-image analysis from the live screen through Gallery
  (pick a photo) and Take Picture (take a photo), and from the still screen's own Gallery and Take
  Picture buttons.
- **FR-002**: Picking a photo MUST use the platform's system photo picker, which gives the app
  access only to the chosen image. The app MUST NOT request photo-library read or write
  permission on either platform. Where the system photo picker is not available on a supported
  OS version, the system document picker filtered to images MUST be used instead; it also needs
  no library permission.
- **FR-003**: Take Picture MUST use the platform's standard photo-capture UI and MUST NOT save the
  photo to the user's photo library or any shared storage.
- **FR-004**: Take Picture MUST be hidden when the device has no camera. When camera permission is
  denied, Take Picture MUST follow 002's denied-permission handling. Gallery MUST work whatever
  the camera state.
- **FR-005**: Cancelling the picker or capture UI MUST return the user to the live screen if no
  still image is loaded, and otherwise MUST leave the current still state untouched.
- **FR-006**: The image's EXIF orientation (all eight values) MUST be applied before display and
  classification.
- **FR-007**: An image that cannot be opened MUST produce a localized error message (English copy
  owned by this spec, translations by 008)
  and follow the rule in FR-005 for what is shown next. It MUST NOT crash the app.

**The still screen**

- **FR-008**: The still screen MUST show the image fit-centred on load, with a bottom bar
  containing, in this order: **Live, Gallery, Take Picture, the classifier picker, Share**. It
  MUST also show the premium-status entry (006) and the settings entry (007), positioned as they
  are on the live screen.
- **FR-009**: Live, and on Android the system back action, MUST return to the live screen, discard
  the still image, and delete its working copy.
- **FR-010**: The overlay (box style, text placement, sizing, colours) MUST be the one defined by
  002 and 007, and the result lines MUST follow 003's display rules. The result lines MUST be
  exposed as readable text for screen readers and test automation.
- **FR-011**: Each classification of a still image MUST be a single run with no time-averaging.
  The same image, viewport and classifier MUST always give the same result on the same device.
- **FR-012**: When no face is detected in the classified region, the screen MUST show the image
  with no box and a short, localized no-face message (English copy owned by this
  spec, translations by 008).
- **FR-013**: When more than one face is detected, exactly one face MUST be boxed and classified,
  chosen by 002's single-face rule.
- **FR-014**: Share on the still screen MUST hand 005 the current visible viewport (including the
  dark-grey fill) together with the current result. What gets shared and how is defined by 005.

**Zoom, pan and re-classification**

- **FR-015**: Users MUST be able to pinch-zoom from 0.1x to 10x of the fit-centred scale and drag
  to pan. Zoom values outside that range MUST be clamped. Zoom MUST scale about the centre of the
  displayed image, leaving the pan offset unchanged, and each pinch step MUST change zoom by one
  tenth of the pinch's scale change (native damping: new zoom = zoom × (1 + 0.1 × (s − 1)) for a
  step ratio s). Pan MUST NOT be limited; the image may be dragged partly or fully out of view.
  While a gesture is in progress the face box MUST be hidden; the result text stays until the next
  result replaces it.
- **FR-016**: When any pan or pinch gesture ends (all fingers lifted), the app MUST classify
  exactly the visible viewport once. Areas of the viewport not covered by the image MUST be filled
  with a single fixed dark-grey colour, both on screen and in the classified region.
- **FR-017**: The app MUST classify the current viewport again when: an image loads; the classifier
  changes; the user returns from Settings; the viewport changes because of rotation. Only the
  result of the most recent request may be shown.
- **FR-018**: Picking a premium classifier while free MUST behave as 006 defines, and MUST NOT
  change the still image, viewport or current result. The classifier selection is the one
  app-wide selection shared with the live screen and persisted by 003 (FR-033 to FR-035): a change
  on the still screen also applies on live, and vice versa.

**State and privacy**

- **FR-019**: The still image, zoom, pan, selected classifier and latest result MUST survive
  backgrounding, rotation, and visits to Settings, Premium and Share, for as long as the app
  process is alive. They are held in memory only. The state logic (viewport maths, clamping,
  deciding when to re-classify, discarding out-of-date results) MUST live in the pure TypeScript
  core with Jest tests (Principle II).
- **FR-020**: Images MUST enter the still pipeline through one image-source interface, used by the
  picker, the capture UI and injected fixtures alike (Principle III). Test builds MUST let a test
  script the next picker or capture result (a fixture image, a cancel, or an error) with no
  system UI, on simulators and emulators. Release builds MUST NOT contain this scripting hook,
  and 001's release guard MUST check that.
- **FR-021**: The selected or captured photo, the working copy and every derived crop MUST stay on
  the device and MUST NOT be sent over the network. They leave the app only through an explicit
  user share (005). The app MUST NOT modify the user's original photo.
- **FR-022**: Any working copy MUST be kept in app-private storage. It MUST be deleted when the
  image is replaced, when the user returns to live, and on the next cold start if it is still
  there.
- **FR-023**: Classification of still images MUST work fully offline.

**Added in cross-spec review**

- **FR-024**: The dark-grey fill in FR-016 (and the treatment of transparent pixels) MUST be
  **#444444** (opaque), the value of Android `Color.DKGRAY` that native draws behind the image
  before classifying and before sharing (`StillImageActivity.kt`, `canvas.drawColor(Color.DKGRAY)`
  in `classifyDisplayedImage` and in the share-bitmap builder). 005 MUST use the same value.
- **FR-025**: Face detection on still images MUST use the performance-mode setting from 007, as
  native does (one detector configuration for live and still); until 007 exists the default
  "Fast and accurate" mode is used, as in 002 FR-012.
- **FR-026**: Screen-reader announcements follow 002 FR-042: each completed still classification
  announces its result (prefixed with the classifier name, as in 002 FR-030), or the no-face
  message, once and politely. Only the latest request's outcome is announced; superseded results
  (FR-017) are never announced.
- **FR-027**: If classifying the viewport fails, the still screen MUST keep the image, show no box,
  and replace the result with 002's localized "Analysis unavailable" message and a retry button
  that classifies the current viewport again. The next successful classification of any kind
  MUST clear it. A failure MUST NOT crash the app.

### Key Entities

- **Image source**: where a still image came from (library pick, capture, or injected fixture),
  and what came back (an image, cancel, or error). The same contract covers all three.
- **Still image**: the decoded, orientation-corrected image, its pixel size, and a reference to
  its app-private working copy.
- **Viewport**: the zoom factor (0.1–10x of fit) and pan offset that together define the visible
  region, including any part outside the image.
- **Classification request**: viewport, classifier and settings snapshot, plus a sequence number
  so that out-of-date results can be thrown away.
- **Still result**: the chosen face's box in image coordinates (or "no face") and the display lines
  from 003.

## Success Criteria *(mandatory)*

### Measurable Outcomes

Device performance figures are measured on the reference devices named in the plan: at least a
mid-range Android phone and the oldest iPhone supported by the chosen Expo SDK.

- **SC-001**: For a 12 MP photo, the image appears within 1 s and the first result within 2 s of
  the user confirming the pick. For a 48–50 MP photo, within 2 s and 3 s.
- **SC-002**: After a gesture ends, the updated result appears within 1 s.
- **SC-003**: Pinch and pan track the finger with no visible stutter at 50 MP (an average of at
  least 55 fps over a 5 s gesture on the reference devices).
- **SC-004**: Loading 20 photos of 50 MP in a row causes no out-of-memory crash, and memory returns
  to its baseline (within 10%) after going back to live.
- **SC-005**: Fixtures in all eight EXIF orientations show upright, with the same result as the
  upright fixture, in 100% of test runs.
- **SC-006**: No test or manual run of Take Picture adds an item to the device's photo library, and
  the app requests no photo-library permission on either platform (checked from the built app's
  declared permissions).
- **SC-007**: Each user story's Maestro primary scenario passes on both iOS and Android against the
  scripted image source, as part of 001's verification gate.
- **SC-008**: The same fixture, viewport and classifier give identical result text across 10
  repeated runs on one device.

## Assumptions

- **Face selection and overlay** come from 002, and display text from 003. This spec only says
  when they run and what region they get.
- **Dark-grey fill** is one fixed colour, #444444 (FR-024). This was checked against the native
  source: `StillImageActivity.kt` fills the view-sized bitmap with `Color.DKGRAY` (0xFF444444) both
  when classifying the visible area and when building the share image. 005 uses the same colour so
  that the shared image matches the screen.
- **Zoom range** is relative to the fit-centred scale (1x = fit), as in native.
- **Take Picture** uses the platform's standard capture UI, as native does (system camera), not a
  frame from the in-app live preview. The result goes to app-private storage only.
- **State survives** only while the process is alive, as native. Restoring after the OS has ended
  the process is out of scope; the privacy-friendly default is to delete the working copy.
- **Tapping Live** discards the still image. "Leaving and returning" means backgrounding, rotation,
  and visits to Settings, Premium or Share, not going back to live.
- **The live camera** is paused while the still screen is showing, and resumes on return (002 owns
  the resume behaviour).
- **No-face and error copy** is short, localized, and may be playful in keeping with the app's tone.
  The English strings are owned by this spec (set in its plan); 008 catalogues and translates them.
- **Picker filtering**: only images are offered; videos are not supported.
- **Reference devices** and the exact frame-rate measurement method are fixed in the plan.
- **Fixtures**: the shared fixture set (001) gains a two-face image, a no-face image (the existing
  `synthetic/checkerboard` may serve), an EXIF-orientation set, a 50 MP image, a corrupt file, and
  a transparent PNG. Face fixtures stay private, like the existing ones.
