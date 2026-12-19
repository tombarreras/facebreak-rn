# Feature Specification: Share Result

**Feature Branch**: `005-share-result`

**Created**: 2026-11-25

**Status**: Draft

**Input**: User description: "Share the classification result as an image from the live screen (the frame the user saw) and from the still screen (the visible zoomed/panned view). The image carries the photo, the face box, the result text and the header '<Classifier> prediction brought to you by *FaceBreak*'. Use the system share sheet on iOS and Android, handle errors, clean up temporary files, and define behaviour with no face/no result and with camera permission denied."

## Context

The native Android app (1.54) has a Share button on both the live camera screen and the still image
screen (native-app-inventory §2, §3, §4). It shares exactly one JPEG: the live camera frame, or the
visible zoomed and panned still image, with the face box and result text drawn onto it and a header
reading "<Classifier> prediction brought to you by *FaceBreak*". No text or subject is attached.
It hands the image to the system chooser titled "Send to…" and shows the toast "Failed to share
image" on error. When camera permission is denied, Share is hidden on the live screen (§2).

This feature brings that behaviour to iOS and Android in the rewrite. It depends on:

- **001** (test and CI foundation): the injected/fake camera, the Maestro harness and the merge gate
  (type check, lint, Jest, Maestro on iOS and Android) that this feature's verification relies on.
- **002** (live camera classification): the live screen, its overlay and its averaged result.
- **003** (classifiers and display rules): the classifier display names, the result lines, and the
  entertainment disclaimer text.
- **004** (still image analysis): the still screen, its zoom/pan state and its result.
- **007** (settings): box colour and width, font colour and size.
- **008** (localization): translation of the header, error message and share sheet title.

Sharing is the **only** route by which a photo, frame or result may leave the device (constitution,
Privacy). This spec therefore treats "nothing leaves or lingers except the image the user chose to
share" as a core requirement, not an afterthought.

## Clarifications

### Session 2026-12-18

- Q: Where on the shared image is the header drawn, and how does it wrap? → A: At the top start corner, wrapped to the image width over as many lines as needed, with "FaceBreak" in italics at the end of the last line (answered from the native app, `ShareUtils.drawClassifierAndLogo`).
- Q: What pixel size and JPEG quality does the shared image have? → A: The pixel size of the on-screen area that was shared (live preview area or still visible viewport, in device pixels), JPEG quality 100 (answered from the native app, `LivePreviewActivity.getBitmapOfDisplayedImage` and `ImageUtils.saveImageToCache`).
- Q: What is the "fixed legible styling" of the header and disclaimer? → A: White text on a black band at 50% opacity behind each text block; header text is the same size as the result lines (user font-size setting, as native), disclaimer text is 75% of that size (answered from the spec's own legibility rule FR-015 plus native header sizing; the skill's recommended option for the colours).
- Q: What happens when the disclaimer does not fit on one line? → A: It shrinks to fit the image width down to the minimum result-text size, then wraps onto further lines; result lines stack upward directly above the disclaimer block (answered from FR-016 and 002's wrap-and-shrink rules; the skill's recommended option).
- Q: Does tapping Share reset the in-app review streak? → A: Yes, whatever the share outcome (answered from the native app, `Review.resetLaunchInAppReviewCount` in `startShareIntent`, and specs/007-settings-privacy-licenses/spec.md FR-071).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Share a still image result (Priority: P1)

A user has loaded a photo on the still screen, perhaps zoomed and panned to one face, and sees a
result (for example "Apparent age: 34 years (29 to 38)"). They tap Share. The system share sheet
opens with one image: exactly the view they were looking at, with the face box, the result text and
the FaceBreak header drawn on it. They pick a messaging app and send it.

**Why this priority**: Still images are deterministic and the most common thing people show to
friends. This slice delivers the whole value of the feature (compose, hand off, clean up) without
depending on live camera timing.

**Independent Test**: Load a fixture photo into the still screen through the injected image source
(Principle III), select a classifier, and tap Share with the share hand-off replaced by a recording
fake. Verify the fake received exactly one image and no text, and that the composed image matches
the recorded reference image within tolerance. No camera, no real share sheet, no network.

**Acceptance Scenarios**:

1. **Given** the still screen shows a fixture photo with a detected face and a result, **When** the
   user taps Share, **Then** the share sheet is offered exactly one image and no text, subject or
   link.
2. **Given** the user has zoomed and panned so only part of the photo is visible, **When** they tap
   Share, **Then** the shared image shows exactly the visible area, with the same dark grey fill
   outside the photo's edges that the classifier saw (004), and the box and text where the user saw
   them.
3. **Given** the shared image, **When** it is viewed, **Then** it shows the header
   "<Classifier> prediction brought to you by *FaceBreak*" (with "FaceBreak" in italics), the face
   box, every result line shown on screen, and the entertainment disclaimer line.
4. **Given** the user dismisses the share sheet without choosing a target, **When** they return to
   the app, **Then** no error is shown and the still screen is unchanged.

**Maestro primary scenario**: launch with the fake camera and a fixture still image, open the
still screen, choose Age, tap Share, assert that the share fake recorded one image with no text and
that the screen still shows the result.

---

### User Story 2 - Share the live frame I saw (Priority: P1)

A user is pointing the camera at a friend, the live overlay shows "Classically Beautiful (62%)…",
and they tap Share at the funny moment. The shared image is that moment: the frame on screen when
they tapped, with the box and the result text exactly as displayed, not a frame captured a moment
later after the friend has moved or the result has changed.

**Why this priority**: The live screen is the app's home screen and the main place people use it.
Sharing the wrong moment (a later frame, a different result) would make the feature feel broken.

**Independent Test**: Drive the live screen with an injected recorded frame sequence in which the
face and result change between consecutive frames. Tap Share while frame N is displayed and verify
that the composed image is built from frame N and the result displayed with frame N, not from frame
N+1 or later, using the recording share fake.

**Acceptance Scenarios**:

1. **Given** the live screen is showing frame N with a result, **When** the user taps Share, **Then**
   the shared image uses frame N's pixels, frame N's face box and the result text displayed at that
   instant, even if later frames arrive before the share sheet opens.
2. **Given** the front camera is in use (shown mirrored, per 002), **When** the user shares, **Then**
   the shared image is oriented and mirrored exactly as it appeared on screen, and the text is not
   mirrored.
3. **Given** the user taps Share, **When** the share sheet is open and when it closes, **Then** the
   live screen resumes normal classification and the averaging window (002) is not reset by the
   share.

**Maestro primary scenario**: launch with the fake camera playing a fixture sequence, wait for a
result on the live screen, tap Share, assert the share fake recorded one image, and assert the
recorded composition identifies the frame that was on screen at the tap.

---

### User Story 3 - Share is only offered when there is something to share (Priority: P2)

A user who denied camera access, or whose device has no camera, does not see a Share button on the
live screen, matching the native app. A user who taps Share before any face has been found does not
get a share sheet with a "prediction" that predicts nothing.

**Why this priority**: Prevents confusing or broken shares; smaller in value than the share itself.

**Independent Test**: With the fake camera configured to report permission denied, verify the live
screen has no Share control. With the fake camera playing frames containing no face, and with a
fixture still image containing no face, verify Share is shown but disabled and that the share fake
is never called.

**Acceptance Scenarios**:

1. **Given** camera permission is denied or no camera exists, **When** the live screen is shown,
   **Then** the Share control is not present (native parity, inventory §2), while the still screen's
   Share keeps working for loaded images.
2. **Given** the live or still screen has no detected face and therefore no result, **When** the
   user looks at the Share control, **Then** it is visibly disabled, is announced as disabled by
   screen readers, and tapping it does nothing.
3. **Given** a face appears and a result is displayed, **When** the user looks at the Share control,
   **Then** it becomes enabled without any other action.

**Maestro primary scenario**: launch with the fake camera reporting permission denied, assert the
live screen has no Share control; then switch the fake to no-face frames with permission granted and
assert Share is disabled.

---

### User Story 4 - Failures are explained and leave nothing behind (Priority: P3)

If composing or handing off the image fails (for example, storage is full), the user sees a short,
translated "Failed to share image" message and the app carries on. Whether the share succeeds, is
cancelled or fails, the composed image does not pile up on the device and is never saved to the
user's photo library.

**Why this priority**: Rare in practice, but the privacy rule makes clean-up mandatory.

**Independent Test**: Using a share fake configured to fail, and a composition step configured to
fail, verify the error message appears once, the app stays on the same screen, and the app's
temporary share storage holds no leftover image afterwards. Perform ten consecutive shares with the
succeeding fake and verify at most one share image exists in temporary storage at any time.

**Acceptance Scenarios**:

1. **Given** composing or handing off the image fails, **When** the user taps Share, **Then** a
   message "Failed to share image" (translated per 008) is shown once, the screen state is unchanged,
   and any partial file is removed.
2. **Given** any number of earlier shares, **When** a new share starts or the app is launched,
   **Then** earlier share images are deleted, so at most one share image exists at any time.
3. **Given** any share outcome, **When** the user opens their photo library, **Then** no FaceBreak
   share image has been added to it by the app.

**Maestro primary scenario**: launch with the fake camera and a share fake set to fail, produce a
result, tap Share, assert the failure message is visible and the result is still shown.

---

### Edge Cases

- **Double tap / repeated taps**: while a share is being composed or the share sheet is open,
  further Share taps are ignored; only one share sheet opens.
- **Result changes mid-compose**: the composed image always uses the snapshot taken at the tap,
  even if composing takes longer than a frame interval.
- **Face lost between display and tap**: if the frame on screen at the tap had a result, that frame
  is shared; the snapshot is taken from what was displayed, not from what is being processed.
- **Long or many result lines** (e.g. Face Shape groups, Ancestry regions): lines wrap and shrink
  using the same rules as the on-screen overlay (002), and the header, all result lines and the
  disclaimer remain fully inside the image without overlapping each other.
- **Transparent box or text colour** (007 allows "Transparent"): the image is composed with the
  user's settings even if the box or text is invisible; the header and disclaimer use their own fixed
  legible styling so the image is still identifiable.
- **Right-to-left locales** (ar, fa, iw, ur): the header and result lines read in the locale's
  direction; "FaceBreak" stays in Latin script and in italics (008).
- **Premium classifier**: sharing an Ancestry or Character Flaws result needs no extra check; the
  result exists only if the user may see it (006).
- **Orientation change while the sheet is open**: the image already handed off is unaffected; on
  return the screen is laid out normally.
- **App backgrounded or killed while the sheet is open**: the leftover share image is deleted on
  the next share or next launch.
- **No share targets available**: the system share sheet's own empty state is shown; this is not
  treated as an error.
- **Still image with metadata** (location, camera model): the shared image carries no metadata from
  the original photo.

## Requirements *(mandatory)*

### Functional Requirements

**Availability**

- **FR-001**: The live screen and the still screen MUST each offer a Share control (native parity,
  inventory §2–§4).
- **FR-002**: The live screen MUST NOT show the Share control when camera permission is denied or no
  camera exists (native parity, inventory §2). The still screen's Share control MUST NOT depend on
  camera permission.
- **FR-003**: The Share control MUST be disabled whenever the screen has no current result (no face
  detected, or classification not yet produced), and enabled as soon as a result is displayed.
- **FR-004**: The Share control MUST have an accessible label ("Share") and MUST expose its
  enabled/disabled state to assistive technology.

**Snapshot ("what the user saw")**

- **FR-005**: On Share, the app MUST take a snapshot of the displayed state at the instant of the
  tap: the displayed frame or visible still view, the face box, the result lines, the selected
  classifier, and the current display settings. Composition MUST use only this snapshot.
- **FR-006**: On the live screen, the snapshot frame MUST be the frame whose pixels were on screen
  at the tap, paired with the result displayed with it; it MUST NOT be a frame captured after the
  tap.
- **FR-007**: On the still screen, the snapshot MUST be the currently visible area at the current
  zoom and pan, with areas outside the photo filled dark grey (#444444, 004 FR-024, native
  `Color.DKGRAY`), matching what the classifier saw (004).
- **FR-008**: The shared image MUST match the on-screen orientation and mirroring of the photo
  (front camera mirrored as displayed, 002); text MUST never be mirrored.
- **FR-009**: Taking a share snapshot MUST NOT reset or alter live averaging, the selected
  classifier, or the still screen's zoom and pan.

**Composed image**

- **FR-010**: The composed image MUST contain, in this order of layering: the snapshot photo, the face
  box, the result lines, the header and the disclaimer line.
- **FR-011**: The face box MUST use the same rectangle, rounded corners, colour and line width as the
  on-screen overlay (002, 007).
- **FR-012**: The result lines MUST be exactly the lines shown on screen (003), placed at the bottom
  start corner (bottom left in left-to-right locales, bottom right in right-to-left locales, as in
  002 FR-023 and 008 FR-017) and stacked upward, using the user's font colour and size setting and the on-screen wrap and
  shrink rules (002), scaled proportionally to the image size.
- **FR-013**: The header MUST be drawn at the top start corner of the image (top left in
  left-to-right locales, top right in right-to-left locales), wrapped to the image width over as many
  lines as needed, with "FaceBreak" at the end of its last line (native parity, `ShareUtils`). It MUST read "<Classifier> prediction brought to you by FaceBreak", where
  <Classifier> is the selected classifier's localized display name without any premium marker
  (003 FR-003; native's free-user "* " prefix), and the word "FaceBreak" is rendered in italics and never translated (native parity,
  inventory §4, §7).
- **FR-014**: The composed image MUST carry 003's entertainment line (003 FR-029, verbatim and
  localized) at the bottom edge, and, when the shared result is Ancestry, 003's
  Ancestry line (003 FR-030) directly after it (placement per 003 FR-032), so the result is presented as entertainment wherever it is
  forwarded (constitution, Technology & Platform Constraints). The disclaimer MUST be one line when it
  fits; otherwise it shrinks to fit the image width down to the minimum result-text size and then
  wraps onto further lines. The result lines (FR-012) stack upward directly above the disclaimer
  block.
- **FR-015**: The header and disclaimer MUST remain legible regardless of the user's box and text
  colour settings, including on very light or very dark photos: each is drawn in white on a black
  band at 50% opacity spanning its text block. Header text is the same size as the result lines
  (user font-size setting, 002 FR-024, scaled to the image, as native); disclaimer text is 75% of
  that size.
- **FR-016**: Header, result lines and disclaimer MUST NOT overlap one another and MUST lie entirely
  within the image bounds for every classifier's longest expected result.
- **FR-017**: The composed image MUST be a single standard photo file (JPEG, quality 100 as native)
  whose pixel size equals the on-screen area that was shared (the live preview area or the still
  screen's visible viewport, in device pixels, as native), in a format that common messaging,
  email and social apps on both platforms accept, with no location or other metadata copied from
  the source photo or device.
- **FR-018**: The layout of the composed image MUST be produced as a platform-free description
  (image size, photo placement, box rectangle and style, each text run with its position, size,
  colour and italic spans) by the core (Principle II), so it can be verified without rendering or a
  share sheet.

**Hand-off**

- **FR-019**: The app MUST hand the composed image to the platform's standard share sheet on iOS
  and Android. On Android the chooser title MUST be "Send to…" (translated per 008).
- **FR-020**: The share MUST attach only the image: no text, subject, caption or link (native
  parity, inventory §4).
- **FR-021**: The app MUST ignore further Share taps while a share is being composed or the share
  sheet is open.
- **FR-022**: Dismissing the share sheet without choosing a target MUST NOT show any message.
- **FR-023**: If composition or hand-off fails, the app MUST show the message "Failed to share
  image" (translated per 008) once, stay on the same screen with its state unchanged, and remove any
  partial file. Technical details MUST NOT be shown to the user.
- **FR-024**: The share hand-off MUST sit behind an interface that test builds can replace with a
  recording fake that captures the image and attachments and can simulate success, cancellation and
  failure (Principle V).

**Privacy and clean-up**

- **FR-025**: The composed image MUST be written only to the app's private temporary storage and
  exposed only to the target the user picks in the share sheet. The app MUST NOT save it to the
  photo library or any shared location.
- **FR-026**: The app MUST delete all previous share images when a new share starts and when the app
  launches, so that at most one share image exists at any time. The current image is kept until then
  so that receiving apps that read it after the sheet closes still succeed.
- **FR-027**: Sharing MUST NOT make any network request of its own and MUST NOT record any
  analytics or log of what was shared (constitution, Privacy).
- **FR-028**: The recording share fake (FR-024) MUST exist only in test and development builds and
  MUST be selectable only through 001's launch arguments; 001's `release-guard` check MUST be
  extended to fail if a production build contains it.

**Other interactions**

- **FR-029**: Tapping Share MUST count as a non-classifier interaction that resets the in-app review
  streak (007 FR-071; native `Review.resetLaunchInAppReviewCount`), whatever the share outcome.

### Key Entities

- **Share snapshot**: the frozen displayed state at the tap: source (live or still), frame or
  visible view, orientation and mirroring, face box, result lines, classifier, display settings,
  locale.
- **Share composition**: the platform-free layout description derived from a snapshot: output size,
  photo placement, box geometry and style, and text runs (header with italic "FaceBreak", result
  lines, disclaimer) with position, size and colour.
- **Share image**: the single temporary photo file rendered from a composition; at most one exists.
- **Share outcome**: completed, cancelled, or failed (with a user-facing message only for failed).

## Verification

- **Core (Jest)**: snapshot-to-composition is a pure function. Unit tests cover the header text for
  every classifier and the italic span, the premium marker being dropped, line wrapping and shrinking,
  non-overlap and in-bounds for the longest result of each classifier, RTL ordering, mirroring
  rules, disclaimer presence, the enabled/disabled rule, the at-most-one-file clean-up rule and the
  double-tap guard.
- **Rendered image**: for a fixed set of fixture snapshots (still image, zoomed/panned still with
  dark grey fill, mirrored live frame, long multi-line result, RTL locale), the rendered share image
  is compared with a recorded reference image on iOS and Android. A comparison passes when the
  images have the same dimensions and no more than 1% of pixels differ by more than a small
  per-channel tolerance, to allow for font antialiasing and JPEG differences. Changing a reference
  image must be called out in the change, as with golden outputs (Principle IV).
- **End to end (Maestro)**: each user story's primary scenario runs on iOS and Android against the
  fake camera with the recording share fake; the real share sheet is never opened in automation.
- All of the above run under the merge gate defined by 001.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From a displayed result, the share sheet appears within 1 second of tapping Share on
  a mid-range device.
- **SC-002**: In automated tests over a recorded sequence where the result changes every frame, 100%
  of shares are composed from the frame and result on screen at the tap.
- **SC-003**: 100% of the reference share images match within the stated tolerance on both
  platforms.
- **SC-004**: After any number of shares and any mix of success, cancellation and failure, the app's
  temporary storage holds at most one share image, and zero images are added to the photo library.
- **SC-005**: Every shared image a recipient opens shows the header, the result exactly as the
  sender saw it, and the entertainment disclaimer, with no text cut off.
- **SC-006**: Share is never offered on the live screen without camera access, and a disabled Share
  never opens the share sheet (0 occurrences in the Maestro suite).

## Intentional differences from the native app

- **Share is disabled when there is no result.** The inventory does not record a no-face rule; the
  native app draws whatever overlay is present, so it can share a bare frame headed "<Classifier>
  prediction brought to you by FaceBreak" with no prediction. The rewrite disables Share until a
  result exists, because a "prediction" with no prediction is confusing and wasteful.
- **Entertainment disclaimer on the image.** Native has no disclaimer anywhere (inventory §1, Tone).
  The constitution requires humorous models to be presented as entertainment, and a shared image
  travels without the app's context, so the image carries 003's short disclaimer.
- **Header and disclaimer have fixed legible styling.** Native draws everything with the user's
  text settings; with a transparent or low-contrast colour the header can vanish. The rewrite keeps
  the user's settings for the box and result lines but guarantees the header and disclaimer are
  readable.
- **Translated error message.** Native's "Failed to share image" toast is hard-coded English
  (inventory §7); the rewrite translates it (008).
- **Explicit clean-up and metadata stripping.** Native writes a cache file and leaves clean-up to
  the system. The rewrite keeps at most one share image and strips source metadata, to meet the
  constitution's privacy rule.
- **Live snapshot guarantee.** Native shares "the live camera frame" without a stated rule for
  which one; the rewrite requires the frame on screen at the tap.
- **iOS.** Native is Android-only; iOS uses its standard share sheet, which has no title.

## Assumptions

- No text is attached to the share (parity). Attaching text would add a translated string to every
  share, is handled inconsistently by receiving apps (some drop the image or the text), and the
  header already brands the image. Revisit only if store-listing links become a goal.
- The disclaimer wording comes from 003 (FR-029, and FR-030 for Ancestry); this spec only places
  it on the image. There is no separate "short form".
- On iOS, "Share" uses the standard system share sheet with its default set of actions; the app does
  not exclude actions (such as Save Image) that the user chooses themselves. A user explicitly
  saving via the sheet is a user-initiated share, not the app saving to the library.
- Share images are kept until the next share or launch rather than deleted when the sheet closes,
  because some Android targets read the file after the chooser returns.
- The live preview keeps running while the share sheet is open; the snapshot, not a paused preview,
  is what guarantees the right moment.
- Native strings "Send to…" and "Failed to share image" are reused as the source text for 008.
- Only one face is ever drawn or shared, as on the live and still screens (002, 004).
