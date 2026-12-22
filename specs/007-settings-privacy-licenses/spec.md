# Feature Specification: Settings, Privacy Notice, Licenses, and In-App Review

**Feature Branch**: `007-settings-privacy-licenses`

**Created**: 2026-11-25

**Status**: Draft

**Input**: User description: "The Settings screen with every surviving native setting (box line width, box colour, font colour, font size, face-detection performance mode, analysis time), stored as stable keys rather than translated labels; a Premium Status entry linking to 006; an in-app privacy notice plus a hosted privacy-policy URL and matching store privacy declarations; an open-source licenses screen generated from the real dependency tree, including model and icon attributions; an About section with the app version and the entertainment disclaimer; and the cross-platform in-app review prompt with its opt-out setting. The retired GDPR consent, Usage data, and Personalized ads settings must not appear."

## Context

The native Android app (1.54) has a Settings screen (`specs/native-app-inventory.md`, section 6) backed by
the default SharedPreferences. It holds overlay appearance settings, two detection/averaging settings, a
Premium Status link, an in-app review switch, Google's Open Source Licenses screen, and three
privacy/ads entries that the constitution has retired. It has no About screen, no version display and no
privacy policy, and it never shows the Flaticon credits that its icons require (inventory section 8).

This feature carries the surviving settings over to iOS and Android, adds what the stores and licences
require (privacy notice and policy URL, attributions, version), and ports the in-app review prompt.

Out of scope, handled by other specs:

- How the overlay draws the box and text, the averaging window, and the detector itself: **002**.
- Classifier display rules and the wording of the entertainment disclaimer: **003**.
- Still-image re-classification behaviour: **004**.
- Drawing the overlay into a shared image: **005**.
- The Premium screen, purchase, restore and entitlement status: **006**.
- Translation of every string in this feature, including the privacy notice: **008**.
- The merge gates (type check, lint, Jest, Maestro on both platforms) this feature relies on: **001**.

## Clarifications

### Session 2026-12-19

- Q: Once a classifier-change streak has reached 6 but a time rule blocked the request, does a 7th, 8th, ... consecutive change trigger the request as soon as the time rules are met? → A: Yes. The streak stops growing at 6 and every further consecutive classifier change re-checks the rules, until a request or another interaction resets it. (answered from the native app, `Review.kt`: the count is capped at 6 and each later change re-checks)
- Q: Does sending the app to the background, locking the screen, or rotating the device reset the review streak? → A: No. Only the interactions listed in FR-071, a review request, or a cold start (new session) reset it. (answered from the native app: `onPause`/`onResume` never reset the count; only taps on other controls do)
- Q: Are the numeric settings (box line width, analysis time) entered by typing into a text field, or may a slider or stepper be used instead? → A: A text field with a numeric keyboard that validates when the user confirms, as in native; no slider or stepper. (answered from the native app, which uses `EditTextPreference` with `numberDecimal`, and from this spec's own Maestro scenario, which types "abc")
- Q: What happens when a box line width with more than one decimal place (for example "7.55") is entered? → A: It is refused with the allowed-range message, like any other invalid value; it is not rounded. (answered from the skill's recommended option; native has no rule, and FR-017 already defines refusal behaviour)
- Q: What contact channel does the privacy notice give for privacy questions? → A: One configured developer contact email, the same address as the store listings' developer contact, held in app configuration next to the policy URL and shown in both the in-app notice and the hosted policy. The actual address is entered at release time. (answered from the skill's recommended option; native has no privacy notice, and both stores require a developer contact on the listing)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Customise how results look on the overlay (Priority: P1)

A user opens Settings from the camera screen and changes the box colour, box line width, font colour or
font size. When they return, the box and result text on the overlay use the new values, and the values are
still in effect after the app is closed and reopened or the device language is changed.

**Why this priority**: These are the settings users actually touch, they exist in the shipping app
(parity), and the native app's habit of resetting them on a language change is a known defect.

**Independent Test**: Launch the app with the fake camera feeding a fixed frame that contains one face
(Principle III). Open Settings, set box colour to Red, line width to 10, font colour to Yellow, font size to
Very Large, and go back. The overlay's box and text report the new style. Relaunch the app and confirm the
values persisted. In Jest, the pure core's settings module returns the same values after a simulated
restart and after the display language changes.

**Maestro primary scenario**: launch with the fake camera showing one face → tap the settings control →
choose Box colour → Red → back → assert the overlay box reports colour "red" (via exposed overlay
attributes or screenshot comparison; the plan decides which) → relaunch → assert it is still red.

**Acceptance Scenarios**:

1. **Given** a fresh install, **When** the user opens Settings, **Then** box line width is 5, box colour
   is Green, font colour is White, font size is Medium, performance mode is "Fast and accurate", analysis
   time is 5 seconds, and in-app review is on.
2. **Given** the overlay is showing a face, **When** the user changes box colour to Red and returns to the
   camera, **Then** the next drawn frame shows a red box.
3. **Given** font size is Medium, **When** the user selects Very Large and returns, **Then** the overlay's
   base text size is 1.5 times the Medium size (the overlay's own fit-to-screen shrinking, defined in 002,
   still applies).
4. **Given** box colour is Red, **When** the device language changes from English to German and the app is
   reopened, **Then** box colour is still Red and is shown with its German label.
5. **Given** a still image is on screen (004), **When** the user changes font colour and returns, **Then**
   the still image's overlay uses the new font colour.

---

### User Story 2 - Enter numeric settings safely (Priority: P1)

A user edits box line width or analysis time. They can enter a number, but values that are not numbers,
are empty, or are outside the allowed range are refused with a short explanation, and the previous value is
kept.

**Why this priority**: The native app accepts free text in these fields; a bad value there can break the
overlay or the averaging window. Validation protects the core experience.

**Independent Test**: Jest tests of the pure core's validation for every input class (valid, boundary,
out-of-range, non-numeric, empty, locale decimal separator). With the fake camera, enter an invalid value in
Settings and confirm the overlay still draws with the previous value.

**Maestro primary scenario**: open Settings → Box line width → enter "abc" → assert an error message is
shown and the stored value is still 5 → enter "12" → back → assert the overlay box reports width 12.

**Acceptance Scenarios**:

1. **Given** box line width is 5, **When** the user enters "abc", "", "0" or "50", **Then** the value is
   refused with a message stating the allowed range, and 5 is kept.
2. **Given** box line width is 5, **When** the user enters "7.5" (or "7,5" in a locale that uses a decimal
   comma), **Then** 7.5 is saved.
3. **Given** analysis time is 5, **When** the user enters "10", **Then** 10 seconds is saved and the live
   averaging window (002) restarts using 10 seconds.
4. **Given** analysis time is 5, **When** the user enters "2.5" or "31", **Then** the value is refused with
   a message stating that a whole number from 1 to 30 is required.

---

### User Story 3 - Read what the app does with my data (Priority: P1)

A user, or a store reviewer, opens the privacy notice from Settings and reads, in plain language, that
photos, camera frames and results never leave the device unless the user shares a result, that there are
no ads, analytics or tracking, and that the only network use is the app store's purchase service. A link
opens the same policy on the web.

**Why this priority**: Both stores reject submissions without a privacy policy URL, and the constitution's
privacy rule is a selling point that should be visible to users. It blocks release.

**Independent Test**: With the device offline and the fake camera in use, open Settings → Privacy and
confirm the full notice is shown (it is bundled, not fetched). Confirm the policy link targets the
configured URL.

**Maestro primary scenario**: launch with the fake camera in airplane mode → Settings → Privacy notice →
assert the text "never leave your device" (or its agreed equivalent) and the no-ads/no-analytics statement
are visible → assert the "View online" link is present.

**Acceptance Scenarios**:

1. **Given** no network connection, **When** the user opens the privacy notice, **Then** the whole notice
   is displayed.
2. **Given** the notice is open, **When** the user taps the online policy link, **Then** the configured
   policy URL opens outside the app (system browser).
3. **Given** a release build is being prepared, **When** its store metadata is checked, **Then** the
   App Store privacy label is "Data Not Collected", the Play Data safety form declares no data collected
   and none shared, and both list the same policy URL the app links to.

---

### User Story 4 - Choose detection accuracy and averaging (Priority: P2)

A user switches face-detection performance mode between "Fast and accurate" and "Slow and even more
accurate", or changes analysis time, and the live camera picks up the change when they return, without
restarting the app.

**Why this priority**: Parity with native; used by fewer people than the appearance settings.

**Independent Test**: In Jest, the core exposes the selected mode and analysis time to the detection and
averaging configuration, and a change produces a new configuration. With the fake camera, switch mode and
confirm the camera pipeline reports the new mode and keeps producing results.

**Maestro primary scenario**: launch with the fake camera → Settings → Performance mode → "Slow and even
more accurate" → back → assert results are still shown for the injected face and the pipeline reports the
accurate mode.

**Acceptance Scenarios**:

1. **Given** mode is "Fast and accurate", **When** the user selects "Slow and even more accurate" and
   returns, **Then** subsequent detection uses the accurate mode, and the overlay keeps showing results for
   the injected face.
2. **Given** live results are being averaged, **When** analysis time changes, **Then** the averaging
   window restarts with the new length.

---

### User Story 5 - Open-source licenses and credits (Priority: P2)

A user opens Licenses from Settings and sees every third-party component the shipped app contains, with its
licence, plus credits for the bundled models and icons, including "Face id" by inipagistudio and "Crown" by
Freepik, both from Flaticon.

**Why this priority**: Licence compliance. Native shows OSS licences (parity) but omits the Flaticon
attributions that the free Flaticon licence requires.

**Independent Test**: A build-time check produces the licence list from the resolved production dependency
tree and fails if any shipped component has no licence information or any bundled third-party asset has no
attribution entry. With the fake camera, open the Licenses screen and find a known dependency and both
Flaticon credits.

**Maestro primary scenario**: Settings → Open-source licenses → assert the entries "Face id" (inipagistudio,
Flaticon) and "Crown" (Freepik, Flaticon) are visible → open one known dependency entry → assert its licence
text is shown.

**Acceptance Scenarios**:

1. **Given** a dependency is added to or removed from the shipped app, **When** the app is rebuilt,
   **Then** the Licenses screen reflects the change with no hand edit.
2. **Given** a build includes a production dependency without licence information, **When** the build
   runs, **Then** it fails and names the dependency.
3. **Given** the Licenses screen is open, **When** the user selects an entry, **Then** its name, version,
   licence name and full licence or attribution text are shown.

---

### User Story 6 - Premium status and About (Priority: P2)

From Settings a user can see whether they have Premium and open the Premium screen, and can open About to
see the app version and the entertainment disclaimer.

**Why this priority**: The Premium Status entry is parity. About is new but cheap, helps support ("which
version are you on?"), and is where the disclaimer required by the constitution's humour rule is reachable
at any time.

**Independent Test**: With the fake camera and a fake store (006) set to free, open Settings and confirm
Premium Status reads as free and opens the Premium screen. Open About and confirm the version matches the
build's version and build number.

**Maestro primary scenario**: Settings → assert Premium Status shows the free status → tap it → assert the
Premium screen (006) is open → back → About → assert the version string and the disclaimer text (003) are
visible.

**Acceptance Scenarios**:

1. **Given** the user is free, premium, or has a pending purchase, **When** Settings is shown, **Then**
   the Premium Status entry shows that status, using 006's status wording.
2. **Given** About is open, **When** the user reads it, **Then** it shows the app name, the version and
   build number of the running build, the entertainment disclaimer defined in 003 (both lines), and links to the
   privacy notice and the Licenses screen.

---

### User Story 7 - Polite review prompt with an opt-out (Priority: P3)

A user who is clearly enjoying the app (flicking through classifiers) is occasionally offered the
platform's native rate-this-app prompt, never in their first hour and never more than hourly. A user who
does not want it turns off "In-app review" in Settings and is never asked.

**Why this priority**: Ratings matter for the Play listing and gate the staged rollout, but the feature is
not needed for the app to work.

**Independent Test**: Jest tests of the pure review-trigger state machine with an injectable clock cover
every rule below. With the fake camera, an end-to-end build configuration substitutes a fake review service
and a controllable clock, and records requests so the test can observe them.

**Maestro primary scenario**: in the E2E configuration, with the clock set to more than an hour after first
launch and more than 5 minutes after app start → change classifier 6 times in a row → assert one review
request was recorded → turn off In-app review in Settings → change classifier 6 more times after advancing
the clock by an hour → assert no further request.

**Acceptance Scenarios**:

1. **Given** all time rules are satisfied and the setting is on, **When** the user changes classifier 6
   times in a row with no other interaction between, **Then** one review request is made and the counter
   restarts.
2. **Given** the user changes classifier 5 times, then taps Share, then changes classifier once, **When**
   counted, **Then** the streak is 1 and no request is made.
3. **Given** the first launch was 59 minutes ago, **When** the streak reaches 6, **Then** no request is
   made.
4. **Given** the app started 4 minutes ago, **When** the streak reaches 6, **Then** no request is made.
5. **Given** a request was made 30 minutes ago (in this or an earlier session), **When** the streak reaches
   6, **Then** no request is made.
6. **Given** In-app review is off, **When** any streak occurs, **Then** no request is ever made.
7. **Given** the streak reached 6 while the app had been running for only 4 minutes, **When** the user
   keeps changing classifier with no other interaction and a change happens after the 5-minute mark,
   **Then** that change makes one review request.
8. **Given** a streak of 4, **When** the user sends the app to the background and returns (without a cold
   start) and changes classifier twice more, **Then** the streak is 6 and a request is made if the time
   rules hold.

---

### Edge Cases

- **Stored value unreadable or invalid** (corrupted storage, removed option, out-of-range number): that
  setting alone falls back to its default; other settings are kept, and the app does not crash.
- **Stored values from a future app version** (downgrade): unknown keys are ignored; known keys are read as
  normal.
- **Native app settings present after the Play update**: they are ignored; the rewrite starts from its own
  defaults (constitution: settings need not migrate).
- **Transparent box or font colour**: allowed (parity). The overlay is then invisible for that element;
  Settings still shows the choice, so the user can change it back.
- **Very Large font on a small or landscape screen**: the overlay's fit rules in 002 apply; the setting
  value is unchanged.
- **Settings opened while a still image is shown**: on return the still image is re-classified and redrawn
  with the new settings (004 owns re-classification).
- **Policy link with no browser or no network**: the system's normal failure applies; the in-app notice
  remains readable.
- **Review request ignored by the OS** (iOS shows at most 3 prompts per 365 days and may show none; Play
  applies its own quota): the app cannot tell and must not retry sooner than the hourly rule; the request
  still counts as made.
- **Locked classifier picked while free** (opens Premium, 006): counts as an interaction other than a
  classifier change and resets the streak.
- **App backgrounded, screen locked, or device rotated mid-streak**: the streak is kept; only a cold start
  begins a new session with a streak of 0.
- **Clock moved backwards** by the user: a "last request" or "first launch" time in the future is treated
  as "now" so the user is not prompted early and the prompt is not blocked forever.

## Requirements *(mandatory)*

### Functional Requirements

**Settings screen and storage**

- **FR-001**: The app MUST provide a Settings screen reachable from the live camera screen and the still
  image screen (entry points placed by 002 and 004).
- **FR-002**: Settings MUST contain exactly these entries: Box line width, Box colour, Font colour, Font
  size, Performance mode, Analysis time, Premium Status, In-app review, Privacy notice, Open-source
  licenses, and About. Grouping and order are a design decision.
- **FR-003**: Settings MUST NOT contain a GDPR or consent entry, a Usage data entry, a Personalized ads
  entry, or any other analytics or advertising control (retired by the constitution).
- **FR-004**: Each setting MUST be stored under a stable, language-independent key with a stable,
  language-independent value (for example `red`, `veryLarge`, `accurate`). Translated labels MUST only be
  used for display.
- **FR-005**: Settings MUST persist across app restarts, device restarts, app updates, and device
  language changes.
- **FR-006**: An unreadable, unknown, or invalid stored value for a setting MUST be replaced by that
  setting's default without affecting other settings.
- **FR-007**: Defaults, validation, and conversion between stored values and the values the overlay and
  detector consume MUST live in the pure core (Principle II), with Jest tests for every setting.
- **FR-008**: The app MUST NOT read or migrate settings stored by the native app.

**Individual settings** (defaults match native, inventory section 6)

- **FR-010**: **Box line width** MUST default to 5 and accept numbers from 1 to 20 inclusive, with at most
  one decimal place; an entry with more than one decimal place (for example "7.55") is refused, not
  rounded. The unit is device-independent points (dp on Android, pt on iOS), not raw pixels as in
  native (decided by the maintainer, 2026-11-25), so the default looks the same on every screen density. Input MUST accept either "." or the current locale's decimal separator.
- **FR-011**: **Box colour** MUST default to Green and offer exactly these 11 options: Red, Green, Blue,
  Yellow, Black, White, Dark Gray, Light Gray, Cyan, Magenta, Transparent.
- **FR-012**: **Font colour** MUST default to White and offer the same 11 options as Box colour.
- **FR-013**: **Font size** MUST default to Medium and offer exactly 5 steps with these multipliers of the
  overlay's base text size: Very Large 1.5, Large 1.25, Medium 1.0, Small 0.75, Very Small 0.5.
- **FR-014**: **Performance mode** MUST default to "Fast and accurate" and offer one alternative, "Slow and
  even more accurate" (native labels, kept for their tone; translations per 008).
- **FR-015**: **Analysis time** MUST default to 5 seconds and accept whole numbers from 1 to 30 inclusive.
- **FR-016**: **In-app review** MUST be an on/off switch that defaults to on.
- **FR-016a**: Box line width and analysis time MUST be entered in a text field with a numeric keyboard
  that validates when the user confirms the entry (native parity); a slider or stepper MUST NOT replace it.
- **FR-017**: A refused numeric entry MUST leave the previous value in place and show a message, announced
  once to screen readers (002 FR-042), that states the allowed range.
- **FR-018**: Every Settings control MUST have an accessible label, and its current value MUST be
  announced by screen readers.

**When changes take effect**

- **FR-020**: Box line width, box colour, font colour and font size changes MUST apply to the next frame
  the overlay draws after the user leaves Settings, on both the live and still screens, and to any image
  shared afterwards (005).
- **FR-021**: A performance mode change MUST apply to face detection from the next processed frame after
  the user leaves Settings, without restarting the app.
- **FR-022**: An analysis time change MUST restart the live averaging window (002) with the new length.
- **FR-023**: Changes MUST be saved as soon as they are confirmed in Settings; there is no separate Save
  action, and leaving Settings by any means keeps them.

**Premium Status**

- **FR-030**: The Premium Status entry MUST show the current entitlement status (free, premium, or
  pending) in the wording defined by 006, and MUST open the Premium screen (006) when selected.

**Privacy**

- **FR-040**: The app MUST include a privacy notice, bundled with the app and readable offline, that states
  in plain language:
  - photos, camera frames and classification results are processed on the device and never leave it,
    unless the user explicitly shares a result;
  - the app contains no advertising and no tracking, and sells no data;
  - Google ML Kit, which finds faces on the device, sends Google technical diagnostics and usage
    metrics (device and app details, performance, events and error codes, a per-installation
    identifier), never photos, frames or results (amended 2026-12-22, research A-45);
  - the only other network use is the app store's purchase and restore service;
  - what is stored on the device (settings, the last chosen classifier (003 FR-033), review-prompt
    timing, the premium status described in 006, and temporary working and share images that are
    deleted automatically (004 FR-022, 005 FR-026)) and that uninstalling the app removes it;
  - the camera permission is used only for on-device classification; photos are chosen through the
    system photo picker, which gives the app only the chosen photo, and no photo-library permission
    is requested (004 FR-002);
  - how to contact the developer about privacy: a single configured developer contact email, the same
    address listed as the developer contact on both store listings, stored in app configuration beside
    the policy URL and used by both the in-app notice and the hosted policy.
- **FR-041**: The privacy notice MUST link to a hosted privacy policy at a single configured URL whose
  content says the same as the in-app notice. The URL is hosted on **GitHub Pages** (decided by the
  maintainer, 2026-11-25). The source page lives in this repository, so the policy and the in-app notice
  change in the same pull request. It must stay reachable for as long as either store listing exists. The
  repository is private, so the plan must choose a Pages setup that publishes only the policy page, such as
  a separate public repository or Pages visibility settings.
- **FR-042**: The same policy URL MUST be entered in the App Store Connect and Play Console listings.
- **FR-043**: The App Store privacy declaration, the iOS build's privacy manifest and the Play Data
  safety form MUST declare no tracking and only the diagnostics ML Kit collects: on iOS Device ID,
  Performance Data, Other Diagnostic Data and Product Interaction, not linked to the user, not used for
  tracking, for analytics; on Play the matching device-ID, app-info-and-performance and app-activity
  types, collected, not shared, encrypted in transit. Nothing else is collected (amended 2026-12-22,
  research A-45; it replaced "Data Not Collected").
- **FR-044**: The release checklist MUST require re-checking FR-040 to FR-043 whenever a dependency that
  touches the network, storage, or device identifiers is added.

**Licenses and attributions**

- **FR-050**: The Open-source licenses screen MUST be generated at build time from the resolved dependency
  tree of the shipped app, covering both the JavaScript dependencies and the native dependencies of each
  platform. Development-only dependencies MUST be excluded.
- **FR-051**: Bundled assets that are not packages (classifier models, the face detector's model if
  bundled separately, icons, images, fonts) MUST be credited from an attribution record kept beside the
  assets, and the screen MUST show those credits alongside the dependency licences.
- **FR-052**: The attributions MUST include "Face id" icon by inipagistudio from Flaticon and "Crown" icon
  by Freepik from Flaticon, each with the attribution wording and link the Flaticon free licence requires.
- **FR-053**: The build MUST fail if a shipped dependency has no licence information, or if a bundled
  third-party asset has no attribution record.
- **FR-054**: Each entry MUST show the component name, version (where one exists), licence name, and the
  full licence or attribution text.

**About**

- **FR-060**: About MUST show the app name, the version and build number of the running build, and the
  entertainment disclaimer whose wording is defined by 003: both the entertainment line (003 FR-029)
  and the Ancestry line (003 FR-030), as 003 FR-032 places them.
- **FR-061**: About MUST link to the privacy notice and the Open-source licenses screen.

**In-app review**

- **FR-070**: The app MUST request the platform's native in-app review prompt (Play In-App Review on
  Android, the system review request on iOS) only when all of these hold:
  - the In-app review setting is on;
  - the user has just made a classifier change that is their 6th or later consecutive one, with no other
    user interaction since the streak began (the streak stops growing at 6, and each further consecutive
    change re-checks these rules);
  - at least 1 hour has passed since the first launch of this app;
  - at least 5 minutes have passed since the app was started (cold start);
  - at least 1 hour has passed since the last review request.
- **FR-071**: Any user interaction other than choosing a classifier (any button, opening Settings, Share,
  Gallery, Take Picture, camera toggle, zoom or pan, or choosing a locked classifier that opens Premium)
  MUST reset the streak to 0. A request MUST also reset the streak to 0. Sending the app to the
  background, locking the screen, and rotating the device MUST NOT reset the streak.
- **FR-072**: The first-launch time and the last-request time MUST persist across restarts. The streak and
  app-start time are per session.
- **FR-073**: The trigger MUST be a pure core state machine whose clock is injected, with Jest tests for
  each rule in FR-070 to FR-072 and for a clock moved backwards (Edge Cases).
- **FR-074**: The app MUST NOT show its own pre-prompt, ask for a rating in its own UI, or offer anything in
  return for a review. It MUST NOT depend on whether the OS actually displayed the prompt.
- **FR-075**: End-to-end builds MUST be able to substitute a fake review service and a controllable clock
  so that Maestro can observe review requests (Principle V). These substitutes MUST NOT be present in store
  builds; 001's `release-guard` check MUST be extended to fail if a production bundle contains them.

### Intentional differences from the native app

| Native behaviour (inventory section) | Rewrite | Reason |
|---|---|---|
| Colour and size stored as translated text; a language change can reset them (6) | Stable keys and values (FR-004, FR-005) | Fixes a defect; makes storage testable and language-independent. |
| Line width and analysis time accept any free text (6) | Validated ranges: width 1–20, analysis time 1–30 whole seconds (FR-010, FR-015, FR-017) | Prevents values that break the overlay or averaging; ranges include the defaults and every sensible value. |
| Native preferences under keys such as `pref_key_face_box_line_width` | Not read (FR-008) | Constitution: settings need not migrate. Users see defaults once after the update. |
| GDPR, Usage data, Personalized ads entries (6) | Absent (FR-003) | Retired by the constitution with ads and analytics. |
| No privacy notice or policy URL (6) | In-app notice plus hosted policy and store declarations (FR-040 to FR-044) | Required by both stores; makes the constitution's privacy rule visible. |
| No About screen or version display (6) | About with version and disclaimer (FR-060) | Supports bug reports; gives the 003 entertainment disclaimer a permanent home. |
| Google's Android-only OSS licenses screen; Flaticon credits never shown (6, 8) | Cross-platform licenses screen generated from the dependency tree, plus asset attributions with a build check (FR-050 to FR-054) | iOS needs an equivalent; the free Flaticon licence requires attribution. |
| Review prompt on Android only; "first hour after install" (6) | Both platforms; "first hour after first launch of the rewrite"; last-request time persisted (FR-070, FR-072) | iOS parity; the app cannot reliably read install time on both platforms, and persisting the last request makes "at most hourly" hold across restarts. iOS additionally applies its own limit of 3 prompts per 365 days. |

### Key Entities

- **Setting definition**: a stable key, a type (number, choice, or switch), a default, and its allowed
  values or range. Owned by the core.
- **Settings record**: the persisted map from setting keys to stable values, with a format version so that
  later releases can add settings safely.
- **Review prompt state**: first-launch time and last-request time (persisted); app-start time and the
  current classifier-change streak (per session).
- **Licence entry**: a shipped component's name, version, licence name, and licence text, generated at
  build time.
- **Attribution record**: a bundled non-package asset, its author, source, licence, and required credit
  wording and link.
- **Privacy policy**: the in-app notice text and the hosted policy URL, kept saying the same thing.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A changed appearance setting is visible on the overlay on the first frame drawn after the
  user leaves Settings, in 100% of Maestro runs on both platforms.
- **SC-002**: 100% of settings survive an app restart and a device language change in end-to-end tests,
  with zero resets.
- **SC-003**: Jest covers 100% of the validation and default rules for the six value settings and every
  rule of the review trigger, including the time boundaries (59 vs 60 minutes, 4 vs 5 minutes).
- **SC-004**: The privacy notice is fully readable with no network connection.
- **SC-005**: Both store submissions are accepted on their privacy requirements without a rejection for
  missing or inconsistent privacy information.
- **SC-006**: 100% of shipped dependencies and bundled third-party assets appear on the Licenses screen;
  the build check catches a deliberately unlicensed test dependency.
- **SC-007**: No Settings or About screen in any locale contains a consent, usage-data, or ads entry
  (checked by Maestro on both platforms).
- **SC-008**: A user can reach any setting from the camera screen in 2 taps or fewer.

## Assumptions

- Ranges: box line width 1–20 (native default 5; 0 would hide the box, which Transparent already does) and
  analysis time 1–30 whole seconds (native default 5; 30 s is already a very slow overlay).
- The line-width unit is whatever unit 002 uses for the overlay box; this spec only fixes the number.
- Numeric settings are entered through a text field that validates on confirm (FR-016a, native parity).
- Transparent stays available for font colour as well as box colour, for parity, even though it hides the
  results.
- The Performance mode labels keep the native wording and its tongue-in-cheek tone.
- The privacy notice names the developer's contact email as listed on the store pages (FR-040); the exact
  address is a configuration value entered at release time, and the release checklist (FR-044) confirms it
  matches both listings.
- The user-initiated system share (005) and the stores' own handling of purchases are not "data
  collection" under either store's definitions, so "Data Not Collected" and "no data collected or shared"
  are accurate.
- The classifier models were trained by the developer; their attribution records state that, plus the
  licence of any base model or weights they derive from, which the plan must confirm.
- "Consecutive classifier changes" counts selections in the classifier picker on either the live or still
  screen. Choosing the already-selected classifier does not count.
- The review prompt's first-launch time starts at the first launch of the rewrite, including for users
  upgrading from the native app, so upgraders also get a one-hour grace period.
- Strings in this feature are translated under 008; this spec defines only the English source and that the
  notice must be translatable.
- The verification gate described in 001 (type check, lint, Jest, Maestro on iOS and Android) is available.
