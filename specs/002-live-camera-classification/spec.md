# Feature Specification: Live Camera Classification

**Feature Branch**: `002-live-camera-classification`

**Created**: 2026-11-25

**Status**: Draft

**Input**: User description: "The main live-camera screen end to end, using one classifier (Age)
as the vehicle: camera permission flow, front/back camera and no-camera devices, face detection
and single-face behaviour, overlay box and result text, classification throttling and sliding-window
averaging, the classifier picker as a UI element, the no-face state, performance targets,
orientation, screen-reader accessibility of results, the bottom bar as entry points to 004/005/007,
and support for Android devices with 16 KB memory pages."

## Overview

The live camera is FaceBreak's launcher screen. The user points the camera at a face, a box is
drawn around it, and a classification result (here, apparent age) is shown and refreshed several
times a second, smoothed over the last few seconds so it doesn't flicker.

This spec defines that screen end to end with **one classifier, Age**, so the whole pipeline
(camera, face detection, cropping, inference, averaging, display, accessibility) is proven before
the other classifiers are added. It also defines the contracts that other features plug into:

| Concern | Owned by |
|---|---|
| The full classifier list, every display rule, golden tests for all models | 003 |
| Gallery and Take Picture (still-image analysis) | 004 |
| Share | 005 |
| Premium status icon target, purchase, restore, what is locked | 006 |
| Settings values (box colour/width, font colour/size, performance mode, analysis time), privacy notice, licenses, in-app review | 007 |
| Translations, RTL mirroring of layout | 008 |

The native reference is Android FaceBreak 1.54 (`specs/native-app-inventory.md`, §2 "Live camera"
and §1 "Age"). The verification gate, the fake frame source and golden tests come from
`001-test-ci-foundation`. Jest and Maestro are named because the constitution requires them.

## Clarifications

### Session 2026-12-17

Answered non-interactively under the constitution's Autopilot rule; each answer names its source.

- Q: What does "smaller than 10% of the frame" measure for the minimum face size (FR-012)? → A: The
  face's width as a fraction of the frame's width, as ML Kit's `minFaceSize` defines it; native passes
  0.1 to that option. Not area, not height. (answered from the native app, `FaceDetectorProcessor.kt`)
- Q: When is a multi-face "tie" in FR-013 a tie, and what happens if the centre distance also ties? →
  A: A tie is exactly equal box area in detector coordinates; then the face whose box centre is nearest
  the frame centre wins; if that also ties, the face the detector returned first wins. No tolerance band
  is applied live (near-ties are handled for golden fixtures by 001/009). (answered from the skill's
  recommended option; native has no tie-break)
- Q: When do repeated inference failures switch the screen to the classification error state, and how
  does it recover? → A: When a face has been in view and every classification attempt over one full
  analysis window has failed (no successful sample in the window). The result is replaced by a plain,
  localized "Analysis unavailable" message with a retry button that restarts the camera pipeline; the
  state also clears by itself on the next successful classification. Single failures are dropped
  silently and the last good result stays until its samples age out of the window. (answered from the
  skill's recommended option; native only logs and toasts each failure)
- Q: Where do the bottom bar and result text go in landscape? → A: The landscape layout is the same as
  portrait: the bottom bar stays along the bottom edge of the screen, the top-bar icons stay in the top
  corners, and results stay in the bottom start corner above the bar. (answered from the native app,
  inventory §2 "Orientation" and `layout-land/activity_vision_live_preview.xml`)
- Q: How often may the "No face detected" state be announced when faces flicker in and out? → A: It is
  a live announcement and shares the live 5-second limit with result announcements: announced once when
  the live preview first starts with no face, and afterwards at most once per 5 seconds and only when the
  state changes from face to no face. (answered from the constitution's accessibility principle and the
  skill's recommended option; native has no announcements)

## User Scenarios & Testing *(mandatory)*

All stories are tested with the **fake (injected) frame source** from 001 (Principle III): test
builds replay a fixture image or image sequence through the same interface as the real camera.
Test builds can also inject the **camera permission state** (not yet asked, granted, denied,
permanently denied) and the **set of cameras present** (front and back, back only, front only,
none), so every branch of this spec is reachable on emulators, simulators and CI without a
physical camera or a face. Maestro flows never use a live camera (Principle V).

### User Story 1 - See my apparent age live (Priority: P1)

A user opens the app, points the camera at a face, and within about a second sees a box around
the face and "Apparent age: N years (min to max)" (or "Apparent age: N") at the bottom of the
screen. As they hold still, the result settles; when they move away, the box and result
disappear.

**Why this priority**: this is the product. Everything else on the screen is an entry point to
something else.

**Independent Test**: launch a test build with camera permission injected as granted and the fake
source replaying a single-face fixture. Confirm the box appears around the face and an Age result
appears. Switch the fixture to a no-face image and confirm both disappear. Unit tests in the core
cover throttling, averaging and reset rules with synthetic detection and score streams.

**Maestro primary scenario**: launch with fake source = single-face fixture → assert the result
element is visible and its text starts with the localized "Apparent age" prefix → assert the face
box element is present.

**Acceptance Scenarios**:

1. **Given** permission is granted and the fake source shows one face, **When** the screen opens,
   **Then** a box is drawn around the Age crop region of that face and an Age result is shown
   within the time in SC-001.
2. **Given** a result is showing, **When** frames keep arriving with the same face, **Then** the
   result is recomputed from the average of all classifications in the analysis window
   (default 5 s) and refreshed at least as often as SC-002 requires.
3. **Given** a result is showing, **When** a processed frame contains no face, **Then** the box
   and result are removed and the averaging window is emptied, so the next face starts fresh.
4. **Given** the fake source shows two or more faces, **When** frames are processed, **Then**
   exactly one face (the largest) is boxed and classified.
5. **Given** a static single-face fixture, **When** the averaging window has filled, **Then** the
   displayed result stops changing (it is deterministic for identical input).

---

### User Story 2 - Understand and grant camera access (Priority: P1)

On first launch the user sees a short explanation of why FaceBreak needs the camera (to analyse
faces live, on the device, with nothing uploaded) before the system permission prompt appears. If
they decline, the screen explains what they're missing, still lets them analyse photos from the
gallery, and offers a way to try again or to open system settings.

**Why this priority**: without permission there is no live feature. Native asks for everything at
launch with no context and leaves denied users stranded (inventory §2 "Permissions").

**Independent Test**: launch test builds with each injected permission state and confirm the
screen shown, the buttons available, and that granting (by injecting a state change, or by
Maestro answering the real system prompt where the platform allows) starts the live preview.

**Maestro primary scenario**: launch with permission = not yet asked → assert the explanation is
visible → tap Continue → grant on the system prompt → assert the live screen shows a result from
the fake source.

**Acceptance Scenarios**:

1. **Given** permission has never been asked, **When** the app opens, **Then** an explanation
   appears first, and the system prompt is shown only after the user taps its continue button.
2. **Given** the user grants permission, **When** the prompt closes, **Then** the live preview and
   classification start with no further taps.
3. **Given** the user denies permission (and the system still allows asking again), **When** the
   screen shows, **Then** it shows the denied message, a button to ask again, and the Gallery entry
   point.
4. **Given** permission is permanently denied (the system will not prompt again), **When** the
   screen shows, **Then** it shows the denied message and a button that opens this app's page in
   system settings, plus the Gallery entry point.
5. **Given** the user grants permission in system settings and returns to the app, **When** the app
   comes back to the foreground, **Then** the live preview starts within the time in SC-004 without
   a restart.
6. **Given** permission is denied, **Then** Take Picture, the camera switch and Share are not
   offered (as in native), and Gallery is.

---

### User Story 3 - Choose a classifier from the picker (Priority: P2)

The user opens the classifier picker in the bottom bar and chooses which analysis to run. The
current choice is always visible. Locked (premium) entries are marked; choosing one while not
entitled opens the premium flow and leaves the current classifier running.

**Why this priority**: the picker is the main control on the screen, but with only Age shipped in
this feature its value comes later (003, 006). Its contract has to exist now so those features
just add entries.

**Independent Test**: inject a test classifier catalogue with Age plus one test classifier and one
locked test entry. Confirm the picker lists them in catalogue order with the lock marking, that
switching clears the result and restarts averaging, and that choosing the locked entry triggers the
premium entry point (a test double for 006) without changing the selection.

**Maestro primary scenario**: open the picker → assert Age is shown as selected → choose the
locked test entry → assert the premium entry point was invoked and Age is still selected.

**Acceptance Scenarios**:

1. **Given** a fresh install (no saved selection, 003 FR-034), **Then** Age is the selected
   classifier (native default). Restoring a saved selection on later launches is 003's (FR-033).
2. **Given** a result is showing, **When** the user selects a different unlocked classifier,
   **Then** the result is cleared immediately, the averaging window is emptied, and the next
   result comes only from the new classifier.
3. **Given** the user is not entitled to a locked entry, **When** they select it, **Then** the
   premium flow (006) opens and the previously selected classifier stays selected and keeps running.
4. **Given** a screen reader is on, **When** focus reaches the picker, **Then** it announces the
   control's purpose, the current selection and, for each entry, whether it is locked.

---

### User Story 4 - Front and back cameras, and devices without one (Priority: P2)

The user can switch between the front and back camera. The front camera is the default and is
shown mirrored, like a mirror. Devices with only one camera don't show the switch; devices with no
camera say so and still offer the gallery.

**Why this priority**: parity with native and needed for photographing others, but secondary to
the core loop.

**Independent Test**: inject each camera set. Confirm the default lens, whether the switch is
shown, that the overlay box aligns with the face in both mirrored and unmirrored frames, and the
no-camera message.

**Maestro primary scenario**: launch with both cameras injected → assert the switch is visible →
tap it → assert a result is still produced from the fake source and the active-lens state reads
"back".

**Acceptance Scenarios**:

1. **Given** front and back cameras exist, **When** the app opens, **Then** the front camera is
   active, its preview is mirrored, and the box is drawn on the mirrored face position.
2. **Given** the front camera is active, **When** the user taps the switch, **Then** the back
   camera becomes active, unmirrored, the result is cleared and averaging restarts.
3. **Given** only one camera exists, **Then** that camera is used and no switch is shown.
4. **Given** no camera exists, **Then** the screen shows "No camera detected", Gallery is offered,
   and no permission is requested.

---

### User Story 5 - Results a screen reader can read (Priority: P2)

A blind or low-vision user can hear the current result and whether a face is in view. Native draws
results onto the image only, so screen readers can't read them (inventory §8).

**Why this priority**: an accessibility fix over native, and it is also what lets Maestro assert
on result text.

**Independent Test**: with a screen reader enabled on an emulator (or by inspecting the
accessibility tree), confirm the result element exposes the same text as is drawn, the no-face
state is exposed, and announcements follow FR-030.

**Maestro primary scenario**: launch with a single-face fixture → assert the accessibility element
for the result has text equal to the drawn result → switch to a no-face fixture → assert the
no-face accessibility element is present.

**Acceptance Scenarios**:

1. **Given** a result is shown, **When** the screen reader focuses the result, **Then** it reads
   the full result text, including the classifier name.
2. **Given** the result changes, **Then** the change is announced politely, no more often than
   FR-030 allows, and never interrupting the user's own navigation.
3. **Given** no face is in view, **Then** a "No face detected" state is available to the screen
   reader, though nothing is drawn on the preview.

---

### User Story 6 - Rotate the device (Priority: P3)

The user turns the phone sideways. The preview, box and results re-lay out for landscape, the box
stays on the face, and nothing resets except what a camera restart requires.

**Why this priority**: native supports it (orientation is not locked); it's rarely the main use.

**Independent Test**: on an emulator with the fake source, rotate to landscape and back. Confirm
the box still surrounds the face, the result is visible and not hidden by the bottom bar, and the
selected classifier and lens are unchanged.

**Maestro primary scenario**: launch with a single-face fixture → rotate to landscape → assert the
result and box are visible → rotate back → assert the same.

**Acceptance Scenarios**:

1. **Given** a result is showing in portrait, **When** the device rotates, **Then** within SC-007
   the box is redrawn on the face and the result is shown in the new layout.
2. **Given** a rotation, **Then** the selected classifier, active lens and permission state are
   unchanged.

---

### Edge Cases

- **Face at the edge of the frame**: the Age crop (a shoulder-width square, inventory §1) extends
  past the image. The crop is padded the same way as the native pipeline so golden-pipeline
  results stay comparable; the box is drawn clipped to the visible preview.
- **Face too small** (under the minimum face size in FR-012): treated as no face.
- **Faces flicker in and out** between frames: each processed no-face frame resets, as in native.
  This is accepted for parity (see Assumptions).
- **App goes to the background**: the camera is released and classification stops. On return, the
  camera restarts and averaging starts empty.
- **Permission revoked in system settings while the app is backgrounded**: on return, the denied
  state is shown; the app does not crash.
- **Camera busy or failing** (another app holds it, hardware error): the screen shows a plain,
  localized "Camera unavailable" message with a retry button, not a raw error string (native shows
  "<message>: <exception>" toasts).
- **Inference fails on one frame**: that frame is dropped silently and the last good result stays
  until its samples age out of the window. When a face has been in view and every classification
  attempt over one full analysis window has failed, the result is replaced by a plain, localized
  "Analysis unavailable" message with a retry button that restarts the camera pipeline; the state
  clears by itself on the next successful classification.
- **Slow device**: frames that arrive while one is being processed are dropped, so latency never
  builds up into a queue.
- **Very long result text** (larger font setting, long translations from 008): wraps with an
  indent and shrinks to the fallback size before it would overlap the bottom bar.
- **Settings change while the screen is open** (box colour, font size, analysis time from 007):
  applied on return to the screen; a changed analysis time empties the window.
- **Fake source fixture missing** in a test build: fails visibly per 001, never a blank camera.

## Requirements *(mandatory)*

### Functional Requirements

**Camera permission**

- **FR-001**: The app MUST request only the camera permission for this screen, and only when the
  live camera is about to start. It MUST NOT request other permissions at launch (native requests
  all permissions up front).
- **FR-002**: Before the first system camera prompt, the app MUST show an explanation stating that
  the camera is used to analyse faces live, that analysis happens on the device, and that images
  are not uploaded or stored. Its only action MUST be a neutral continue button, which then shows
  the system prompt (platform guidance forbids an "Allow"-style custom button).
- **FR-003**: When permission is denied but can still be requested, the screen MUST show a denied
  message and a button that requests permission again.
- **FR-004**: When permission is permanently denied, the screen MUST show the denied message and a
  button that opens this app's settings page in the system settings.
- **FR-005**: When the app returns to the foreground, it MUST re-check permission and start or stop
  the live camera to match, without a restart.
- **FR-006**: While permission is not granted, the bottom bar MUST offer Gallery and the classifier
  picker and MUST NOT offer Take Picture, the camera switch or Share.

**Cameras**

- **FR-007**: The front camera MUST be the default when present; otherwise the back camera.
- **FR-008**: The front-camera preview MUST be mirrored, and the overlay MUST be mirrored with it so
  the box sits on the face; result text MUST NOT be mirrored.
- **FR-009**: A camera switch MUST be shown only when both a front and a back camera exist.
  Switching MUST clear the result and empty the averaging window.
- **FR-010**: The lens choice MUST NOT persist between launches (native parity).
- **FR-011**: On a device with no camera, the screen MUST show "No camera detected", MUST NOT
  request camera permission, and MUST offer Gallery and the picker.

**Face detection**

- **FR-012**: Each processed frame MUST be run through on-device face detection that ignores faces
  whose width is less than 10% of the frame's width (native minimum face size 0.1, ML Kit's
  head-width-to-image-width ratio). The detection mode follows the
  performance-mode setting from 007; until 007 exists, the default "Fast and accurate" mode is used.
- **FR-013**: When several faces are detected, only the **largest** MUST be boxed and classified.
  "Largest" means largest box area in detector coordinates. Only exactly equal areas tie; a tie is
  broken by the face whose box centre is closest to the frame centre, then by detector order (first
  returned wins).
- **FR-014**: The face's crop for classification and the drawn box MUST be the same rectangle: the
  classifier's crop expansion applied to the detected face (for Age, the shoulder-width square,
  inventory §1). The crop expansion per classifier is part of the classifier definition owned by 003.

**Classification, throttling and averaging**

- **FR-015**: Only one frame MAY be in processing at a time; frames that arrive meanwhile MUST be
  dropped, not queued. (Amended 2026-12-17, research A-49: processing has two stages, face detection
  and classification, and each holds at most one frame. A frame that finds detection busy is
  dropped; a frame detected while classification is busy updates the box but is not classified.
  Nothing is queued, so latency still cannot build up. On the reference device detection and
  classification one after the other took about 150 ms, short of SC-002. Amended 2026-12-18,
  research A-52: a due face detected while classification is busy is held in one slot, replaced by
  each newer one, and classified as soon as the stage is free; a reset discards it.)
- **FR-016**: The active classifier MUST run at most once every 100 ms (native parity). Between runs,
  the box MUST still follow the latest detected face and the last result MUST stay displayed.
  (Amended 2026-12-18, research A-51: "at most once every 100 ms" is a schedule, at most 10 runs a
  second over any run of them, with consecutive runs at least 60 ms apart so a run is not lost to
  detection timing.)
- **FR-017**: The displayed result MUST be computed from the mean of each label's score over all
  classifications whose timestamps fall within the analysis window, then passed to the classifier's
  display rule. The window length is the "Analysis time" setting from 007 (default 5 s).
- **FR-018**: The averaging window MUST be emptied when: the classifier changes; a processed frame
  has no face; the lens switches; the camera restarts (for example after backgrounding); or the
  analysis-time setting changes.
- **FR-019**: This feature MUST ship the Age classifier and its display rule as the native app
  defines them (inventory §1: "Apparent age: N years (min to max)" when the top ages covering 33% of
  probability span a range, otherwise "Apparent age: N"; "Infant" maps to 0). 003 owns the
  definitive rule and its golden tests and supersedes this one if they differ.
- **FR-020**: Throttling, averaging, reset, face selection and result composition MUST live in the
  platform-free core (Principle II) and be unit tested with synthetic inputs.
- **FR-021**: Live classification MUST work with no network connection and MUST NOT send, store or
  log camera frames, crops or results (constitution, Privacy).

**Overlay and result display**

- **FR-022**: The box MUST be a rounded rectangle with a drop shadow around the crop rectangle,
  using the box colour and width settings from 007 (defaults green, width 5).
- **FR-023**: Result lines MUST be drawn in the bottom start corner of the preview (bottom left in
  left-to-right locales), stacked upward, above the bottom bar and inside the screen's safe area —
  not next to the face (native parity).
- **FR-024**: Result text size MUST be the base size times the font-size setting from 007
  (default Medium = 1.0), falling back to a smaller size when the lines don't fit; long lines MUST
  wrap with a hanging indent. Text colour comes from 007 (default white) and MUST stay legible over
  any preview content (for example with a shadow or outline).
- **FR-025**: When no face is in view, nothing MUST be drawn over the preview (native parity).
- **FR-026**: The Age result is shown as "apparent" age only. The screen MUST NOT present any result
  as a factual measurement; the overall entertainment framing is defined in 003 and 007.

**Classifier picker contract**

- **FR-027**: The picker MUST list the entries supplied by the classifier catalogue (003) in
  catalogue order, show the current selection at all times, and default to Age when there is no
  saved selection. Saving and restoring the selection between launches is owned by 003
  (FR-033 to FR-035), which intentionally differs from native's reset to Age (003 D1).
- **FR-028**: Each entry MUST carry a locked flag supplied by the entitlement rules (006). Locked
  entries MUST be visibly marked with the premium marker defined by 003 (FR-003; native used a
  "* " prefix) and announced as locked to screen readers.
- **FR-029**: Selecting a locked entry while not entitled MUST invoke the premium entry point (006)
  and MUST NOT change the selected classifier. Selecting an unlocked entry MUST apply FR-018.

**Accessibility**

- **FR-030**: The current result MUST be exposed to screen readers as text identical to what is
  drawn, prefixed with the classifier name. Changes MUST be announced politely, no more than once
  every 5 seconds and only when the displayed text changes. The no-face state MUST be exposed as
  "No face detected". It is a live announcement and shares the same 5-second limit: it is announced
  once when the live preview first starts with no face, and afterwards only on a change from face to
  no face, never more than once every 5 seconds counting result announcements.
- **FR-031**: Every bottom-bar and top-bar control MUST have an accessible label and role, and
  touch targets of at least 44×44 points.
- **FR-032**: Stable identifiers MUST exist for the result, the face box, the no-face state, the
  permission screens and each control, so Maestro flows can assert on them.

**Layout and entry points**

- **FR-033**: The screen MUST show a full-screen preview with the overlay, the premium status icon
  at the top start corner (target owned by 006), the settings gear at the top end corner (target
  owned by 007), and a bottom bar containing, in order: Gallery (004), Take Picture (004), the
  classifier picker, the camera switch, Share (005). There is no ad banner (retired).
- **FR-034**: An entry point whose feature is not yet built MUST be hidden rather than shown as a
  dead control. Each entry point's enablement follows FR-006, FR-009 and FR-011.

**Orientation and lifecycle**

- **FR-035**: The screen MUST support portrait and landscape. Rotation MUST keep the overlay aligned
  with the face and MUST NOT change the selected classifier, lens or permission state. The landscape
  layout is the same as portrait (native parity): the bottom bar stays along the bottom edge, the
  top-bar icons stay in the top corners, and results stay in the bottom start corner above the bar.
- **FR-036**: The camera MUST be released when the app leaves the foreground or the screen is
  covered by another screen (still image, settings, premium), and restarted on return.

**Platform compatibility**

- **FR-037**: The Android build MUST load and run on devices that use **16 KB memory pages**: every
  native library shipped, including the on-device inference runtime and the face detector, MUST be
  built and aligned for 16 KB pages (a Google Play requirement). The native app's TFLite library
  failed to load on a 16 KB-page emulator image, so this cannot be assumed.
- **FR-038**: The verification gate (001) MUST include a check that fails if any packaged Android
  native library is not 16 KB-page compatible, and the live-camera Maestro flow MUST pass on a
  16 KB-page Android emulator image.

**Averaging details, test hooks and app-wide announcements** (added in cross-spec review)

- **FR-039**: Averaging (FR-017) MUST be kept per model and per label, so the four Physical Features
  models each have their own history (003 D4). For Emotions, only the top two labels of each
  classification enter the window, and the averaged result passed to the display rule MUST hold
  only the current classification's top two labels, each averaged over the samples in which it
  appeared (native `take(2)` before `ClassificationTracker.merge`, which 003 FR-010 delegates here).
- **FR-040**: The test-only controls this spec relies on (injected camera permission state, injected
  set of cameras, and the front/back label on the fake source) MUST be set through 001's launch
  arguments for test and development builds, and MUST NOT exist in production builds; 001's
  `release-guard` check MUST be extended to fail if they do. Tests that need a face to disappear use
  a 001 sequence fixture whose later frames have no face, or a relaunch with another fixture.
- **FR-041**: The face-selection rule in FR-013 MUST be the same core function used by 001's
  pipeline-level golden runner, so the face classified at pipeline level is the face the live
  screen would classify. A pipeline fixture whose two largest faces are within 5% of each other's
  area SHOULD be excluded from 001's pipeline set, because the centre tie-break is not applied by
  001's native recorder.
- **FR-042**: The announcement rules in FR-030 are the app-wide policy that 003, 004, 006 and 007
  reference: announcements are polite, never interrupt the user's own navigation, and never repeat
  unchanged text. Continuously updating results (live) are limited to one announcement every
  5 seconds. One-off messages (a still-image result or no-face message from 004, a purchase or
  downgrade message from 006, a refused-value message from 007) are announced once when they
  appear and are not subject to the 5-second limit. The entertainment line (003 FR-029, FR-030) is
  readable on focus but MUST NOT be included in result announcements.

### Intentional differences from the native app

| Area | Native 1.54 | Rewrite | Reason |
|---|---|---|---|
| Permission request | All permissions at launch, no explanation | Camera only, when needed, after a short explanation (FR-001, FR-002) | Higher grant rate; platform guidance; the privacy message is a selling point |
| After denial | Fixed message; no retry, no settings link | Ask again, or open system settings when permanently denied; re-checked on resume (FR-003–FR-005) | Native strands denied users until reinstall or manual settings trip |
| Multiple faces | "First detected face", order undefined | Largest face, then nearest centre (FR-013) | Deterministic, testable, and usually the person the user means |
| Screen readers | Results drawn on canvas only, unreadable | Results and no-face state exposed and announced (FR-030) | Accessibility; also makes results assertable in Maestro |
| Errors | "<message>: <exception>" toasts | Plain localized messages with retry (Edge Cases) | Raw exceptions are meaningless to users |
| Missing features | — | Entry points for unbuilt features are hidden (FR-034) | Avoids dead buttons during incremental delivery |
| RTL | Same layout | Results and corners use start/end, mirrored in RTL locales (FR-023, FR-033) | Native has 4 RTL locales; detailed in 008 |
| Ad banner | Top of screen | Removed | Retired by the constitution |
| 16 KB pages | TFLite library fails to load | Required and gated (FR-037, FR-038) | Play requirement |

### Key Entities

- **Camera state**: permission status (not asked, granted, denied, permanently denied), cameras
  present (front, back), active lens, running or stopped.
- **Detected face**: bounding rectangle in frame coordinates, size; the selected face per frame.
- **Classifier entry**: identifier, display name, crop expansion, display rule, locked flag. Supplied
  by 003, locking by 006.
- **Classification sample**: per-label scores and the timestamp of the frame they came from.
- **Averaging window**: the samples within the analysis time for the current classifier and face
  session; emptied on the reset events in FR-018.
- **Displayed result**: the result lines produced by the display rule from the averaged scores, plus
  the box rectangle; also the source of the accessible text.

## Success Criteria *(mandatory)*

### Measurable Outcomes

Performance criteria are measured on the **reference device** (Samsung Galaxy A54 class), feeding a
30 fps injected frame sequence through the live pipeline, unless stated otherwise. Native ran about
20 ms per model inference there with 2 threads.

- **SC-001**: The first Age result appears within **1 second** of the first frame containing a face
  on the reference device, and within **5 seconds** in Maestro flows on CI emulators.
- **SC-002**: With a face in view, the displayed result refreshes at least **8 times per second**
  (native's cap is 10), and the box follows the face at least **10 times per second**.
- **SC-003**: The camera preview stays smooth while classifying: at least **24 fps**, with no stall
  over **100 ms**, over a 60-second run.
- **SC-004**: After granting permission (by prompt or in system settings), the live preview starts
  within **2 seconds**; a permanently denied user reaches the app's system settings page in at most
  **2 taps** from the live screen.
- **SC-005**: For a static fixture, the displayed result is identical across runs once the window is
  full, and unit tests confirm that no sample from before a reset event contributes to any result
  after it (100% of the reset events in FR-018).
- **SC-006**: A screen-reader user can hear the current result and the no-face state; the accessible
  text matches the drawn text in 100% of checked frames, and announcements never exceed one per 5
  seconds.
- **SC-007**: After a rotation, the box is back on the face and the result is visible within
  **1 second**.
- **SC-008**: On a 16 KB-page Android emulator image, the app launches and produces a live Age result
  from the fake source, with zero native-library load failures.
- **SC-009**: Zero network requests are made during live classification (checked with the device
  offline: results still appear).
- **SC-010**: Every user story's Maestro primary scenario passes on both an Android emulator and an
  iOS simulator.

## Assumptions

- **Single classifier scope**: only Age ships here. The picker contract is exercised with an injected
  test catalogue; 003 supplies the real list and 006 the real locked flags.
- **Face detector**: both apps use Google ML Kit, but through a different wrapper and version
  (001 research §5.7), so pipeline-level results are compared at the looser pipeline golden level
  defined in 001 (FR-010 there). Model-level Age golden tests stay in 003.
- **Largest face and golden parity**: 001's pipeline-level reference recorder and its rewrite-side
  detector adapter both already select the largest face by box area, so FR-013 cannot break
  pipeline parity on a multi-face fixture (see FR-041). The pipeline references therefore describe
  the largest face, which on a multi-face photo may differ from what the shipping native app
  (first face ML Kit returns) showed.
- **Largest face** is chosen when several are present; no multi-face mode is offered.
- **No-face reset is immediate**, as in native, with no grace period. If flicker proves a problem in
  practice, a short grace period can be added through a spec amendment.
- **No visible no-face hint**: native shows just the preview; the no-face state is exposed only to
  assistive technology.
- **Settings defaults** (box green width 5, white text, Medium size, 5 s analysis time, "Fast and
  accurate") are used until 007 provides the settings screen.
- **Refresh target of 8/s** is set slightly below native's 10/s cap to allow for the new runtime and
  detector on the reference device; 100 ms remains the minimum interval.
- **The explanation screen's wording**: its content is fixed by FR-002; the exact English copy is
  owned by this feature (set in its plan), and 008 translates it (008 Assumptions, Ownership).
- **The fake source can be labelled front or back** in test builds, so mirroring is testable
  (FR-040).
- **iPad and Android tablets** use the same layout as phones, scaled; no tablet-specific layout.
- **Minimum OS versions** follow the chosen Expo SDK (constitution).
