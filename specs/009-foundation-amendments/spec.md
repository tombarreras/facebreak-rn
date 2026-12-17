# Feature Specification: Foundation amendments

**Feature Branch**: `009-foundation-amendments`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "Foundation amendments: every change or addition to spec 001's test and CI
foundation that specs 002 to 008 require, plus the follow-ups left open by 001: a 16 KB page-size alignment
check on the Android build's native libraries; release-guard coverage for the test-only fakes and
pseudo-locales that later features add; near-tie multi-face fixtures; pipeline-level fixtures for
GenderModel2, HairStyleModel4 and EyeColorModel3 (full faces, selected from E:\mldata and approved by the
agent under delegated reviews); a warm Gradle cache for main (save it only from main, so pull requests
restore main's); and an iOS build cache that brings the iOS job back under 30 minutes, fixing or removing
the Pods cache that `expo prebuild --clean` currently throws away."

## Overview

Spec 001 (`001-test-ci-foundation`) built the test and CI foundation: the fake frame source, the fixture
set and golden references, the verify command, the release guard and the CI gate. Specs 002 to 008 were
written against it and several of them say that 001 "MUST be extended". 001 itself closed with a few
recorded follow-ups. This feature gathers all of them in one place so that the foundation changes are
specified once, built once, and not scattered across feature branches.

The people served are the maintainer (who spot-checks results and pays for CI time) and the coding agent
(which builds every later feature through the same gate and needs it to be fast, complete and honest).
Indirectly it serves app users: the 16 KB check keeps the Android app from failing to start on newer
phones, as the native app's runtime does today.

### Requirements gathered from specs 002 to 008

| Source | What it asks of the 001 foundation | Covered here by |
|--------|------------------------------------|-----------------|
| 002 FR-037, FR-038, SC-008 | The gate fails if any packaged Android native library is not 16 KB-page compatible; Android flows also run on a 16 KB-page emulator image | US1, FR-001 to FR-006 |
| 002 FR-040 | Release guard fails if the injected permission state, injected camera set or fake front/back label exist in production | US2, FR-007 to FR-013 |
| 004 FR-020 | Release guard fails if the still-image scripting hook (scripted picker or capture result) exists in production | US2 |
| 005 FR-028 | Release guard fails if the recording share fake exists in production | US2 |
| 006 FR-032 | Release guard fails if the fake store (own sentinel) exists in production | US2 |
| 007 FR-075 | Release guard fails if the fake review service or controllable clock exist in production | US2 |
| 008 FR-032 | Release guard fails if either pseudo-locale (left-to-right or right-to-left) exists in production | US2 |
| 002 FR-041 and its Assumptions | Pipeline fixtures whose two largest faces are within 5% of each other's area are kept out of the pipeline-level set | US3, FR-014 to FR-018 |
| 003 FR-038, FR-025, Assumptions ("End-to-end fixtures") | GenderModel2 and HairStyleModel4 gain pipeline-level references; pipeline fixtures used by flows have a clear top-label margin | US4, FR-019 to FR-026 |
| 004 Assumptions ("Fixtures") | The shared fixture set gains a two-face image, a no-face image, an EXIF-orientation set, a 50 MP image, a corrupt file and a transparent PNG | US5, FR-027 to FR-030 |

Follow-ups from 001 covered here: the 16 KB finding (001 research, T096 attempt), the removed eye-colour
pipeline fixtures (001 research A-49 outcome), the missing GenderModel2 and HairStyleModel4 pipeline
originals (001 research, fixture selection), the Gradle cache eviction, and the iOS job time raised to
45 minutes on 2026-11-30 (001 SC-003 amendment).

Requirements in 002 to 008 that only say a feature's own checks run "inside 001's gate" (for example 003
FR-022 display goldens, 008 FR-033 and FR-034 locale smoke flows) are owned by those features and are not
re-specified here; this feature only makes sure the gate can take them (FR-031).

### Scope split (2026-11-30)

The maintainer split some of this feature's work into `specs/010-census-and-post-merge`, because it can
only run once this feature is on main (research A-26). The requirement text below is unchanged, but these
parts are delivered and accepted by 010:

- **Census rules and new fixtures**: switching on the census rules after re-recording every pipeline
  reference (FR-014 to FR-016, FR-026), the new GenderModel2, HairStyleModel4 and EyeColorModel3 pipeline
  fixtures (FR-019 to FR-025, SC-003, SC-004), `still/two-faces` (part of FR-027) and the 001 FR-007 note.
- **Cache measurements**: the one-time cache cleanup and cache measurements (FR-035, SC-005, SC-006), the
  warm iOS validation and the 001 SC-003 change back (FR-041, FR-042, SC-007).
- **Planted checks**: the APK-level 16 KB plants and the CI-only quickstart walk (part of SC-001).

This feature merges with `CENSUS_RULES_ENABLED = false`, and the census tooling is built and unit-tested.

## Clarifications

### Session 2026-11-30

- Q: Which Android package does the 16 KB check inspect: the test build CI already makes, or a separate release build? → A: The Android package CI already builds for the device checks; a locally built release package is checked too when one is present. No extra release build is added to CI (answered from this spec's US1 independent test and 001's CI layout; native libraries are the same across variants).
- Q: Once warm iOS runs meet SC-007, what does 001 SC-003 say and what is the iOS job's time limit? → A: SC-003 becomes "every CI job finishes in under 30 minutes with a warm cache; a cold iOS run finishes in under 45 minutes", and the iOS job's timeout stays at 45 minutes so cold runs can finish (answered from SC-007 and US7 scenario 4 of this spec; skill's recommended option).
- Q: On which platforms is the face census (face count and two largest areas) recorded for the near-tie rule? → A: On every platform a pipeline reference is recorded for: Android arm64 (the native-app recorder in tools/golden-recorder also writes the census), Android x86_64 (CI emulator) and iOS (answered from 001's per-architecture golden layout; the existing references hold only `faceFound`, so the recorder gains the census).
- Q: What is the "test-only code area" every module of which must be registered? → A: `src/testing/` (the directory Metro swaps for `src/testing-stub/` in production builds); stub files under `src/testing-stub/` are production code and are not registered (answered from 001's code: metro.config.js).
- Q: Is the 50 MP still-image fixture synthetic or a real face? → A: It is generated reproducibly by upscaling an existing private face fixture, so 004 can classify it; it therefore stays private like other face fixtures (answered from 004 spec Edge Cases "shown and classified" and SC-001/SC-003, with FR-028's rule that real-face fixtures stay private).

## User Scenarios & Testing *(mandatory)*

This feature changes test and CI infrastructure, not app screens, so its "users" are the maintainer and the
coding agent, and its tests are planted failures and measured CI runs. Each story is tested the way 001
SC-001 tests the gate: plant the defect, run the verify command or CI, and confirm it fails naming the
cause; remove the defect and confirm it passes. No story needs a physical camera (Principle III). The only
end-to-end flow this feature adds is the existing smoke flow on a 16 KB-page emulator image, so Principle V
is met by running that flow; no new user-facing feature is introduced.

### User Story 1 - Catch Android native libraries that break on 16 KB-page phones (Priority: P1)

The maintainer wants a pull request to fail if the Android build ships any native library that cannot load
on a device with 16 KB memory pages. The native app's inference runtime failed exactly this way
(`program alignment (4096) cannot be smaller than system page size (16384)`), and Google Play requires 16 KB
support. The check must look at the real packaged app, so a dependency upgrade that quietly brings in a
4 KB-aligned library is caught before merge, and the app must actually launch on a 16 KB-page emulator.

**Why this priority**: an app that does not start is the worst possible regression for the existing Play
users who receive this rewrite as an update, and it cannot be seen on a 4 KB device or emulator.

**Independent Test**: run the check on the current Android test build and confirm it passes and lists every
native library it inspected. Plant a library aligned for 4 KB pages into a copy of the package and confirm
the check fails naming that library, its architecture and its alignment. Run the smoke flow on a 16 KB-page
emulator image and confirm it passes.

**Acceptance Scenarios**:

1. **Given** an Android build whose native libraries are all 16 KB-compatible, **When** the verify gate
   runs, **Then** the 16 KB check passes and its report lists each library and architecture checked.
2. **Given** an Android build containing one library aligned for 4 KB pages, **When** the verify gate runs,
   **Then** the 16 KB check fails, naming the library, the architecture and the alignment found.
3. **Given** a library that is aligned but stored compressed in the package so it cannot be loaded in
   place, **When** the check runs, **Then** it fails naming that library.
4. **Given** a pull request to main, **When** CI runs, **Then** the 16 KB check is part of the gate and a
   failure blocks the merge.
5. **Given** the Android test build, **When** the smoke flow runs on a 16 KB-page emulator image, **Then**
   the app launches and reaches the main screen; later features' Android flows (for example 002's
   live-camera flow) can be added to the same run.

---

### User Story 2 - One release guard for every test-only fake (Priority: P1)

Each later feature adds a test-only control or fake: injected camera permission and camera set (002), the
scripted image source (004), the recording share fake (005), the fake store and its "reset to free" action
(006), the fake review service and controllable clock (007), and the pseudo-locales (008). Each spec says
"001's release guard MUST be extended". The maintainer wants one mechanism that covers all of them, so a
production bundle can never contain any of them, and so a new fake cannot be added without being guarded.

**Why this priority**: a fake store or a "reset to free" action in a store build would let users unlock or
lose premium, and a pseudo-locale in a store build would show garbled text. These are release-blocking.

**Independent Test**: for each registered test-only surface, plant it into the production bundle (as 001's
quickstart plants the fake frame source by removing the production alias) and confirm the release guard fails
naming the surface. Add a new test-only module without registering it and confirm the gate fails asking for
its registration.

**Acceptance Scenarios**:

1. **Given** the production bundles for Android and iOS, **When** the release guard runs, **Then** it checks
   for the marker of every registered test-only surface, not only the fake frame source, and its report
   lists each surface checked.
2. **Given** any one registered surface leaks into a production bundle, **When** the release guard runs,
   **Then** it fails naming the surface, its owning spec and the bundle file it was found in.
3. **Given** a developer adds a test-only module without a registered marker, **When** the gate runs,
   **Then** it fails, naming the module and how to register it.
4. **Given** a feature whose fake has not been built yet (its spec is not implemented), **When** the release
   guard runs, **Then** the registry does not list it and nothing fails; when the feature adds the fake, it
   registers it in the same change.
5. **Given** either pseudo-locale, **When** the production bundle is built, **Then** the release guard
   finds neither of its markers.

---

### User Story 3 - Pipeline goldens are not decided by a coin toss between two faces (Priority: P2)

The live screen picks the largest face, with a centre tie-break (002 FR-013). The native recorder that
produced the pipeline references only picks the largest face. When a photo's two largest faces are nearly
the same size, the two can classify different faces, so the pipeline golden would fail for no real reason,
or pass by luck. The maintainer wants such near-tie photos detected and kept out of the pipeline-level set,
and wants at least one clear multi-face photo in the set so largest-face selection is still tested.

**Why this priority**: it prevents false golden failures and keeps 002 FR-041 true, but no near-tie fixture
is known to be in the set today.

**Independent Test**: run the near-tie check on the current manifest and confirm it reports the face areas
of every multi-face pipeline fixture. Add a fixture whose two largest faces differ by 3% in area and confirm
the gate fails naming it; change it to 20% and confirm it passes.

**Acceptance Scenarios**:

1. **Given** a pipeline-level fixture whose two largest detected faces are within 5% of each other's area
   on any platform's detector, **When** the gate runs, **Then** it fails naming the fixture and both areas,
   unless the fixture is marked excluded from pipeline-level golden with a reason.
2. **Given** the pipeline-level set, **When** the gate runs, **Then** it contains at least one multi-face
   fixture whose largest face is at least 20% larger in area than the next, and its pipeline references
   describe the largest face.
3. **Given** the fixture selection tool, **When** it proposes pipeline fixtures, **Then** it skips near-tie
   photos and says why.

---

### User Story 4 - Every model has pipeline-level coverage on real faces (Priority: P2)

001 recorded no pipeline-level references for GenderModel2 and HairStyleModel4 (no uncropped originals with
matching names), and removed the EyeColorModel3 pipeline fixtures because they were 485x153 eye strips in
which no detector finds a face. 003's Gender, Hair Style and Spanish-wording flows need recorded expected
labels for these models. The maintainer wants full-face pipeline fixtures for all three, chosen from the
maintainer's dataset (E:\mldata) and approved by the coding agent under the constitution's delegated reviews,
with references recorded the same way as the existing ones.

**Why this priority**: 003 depends on it, but the model-level goldens already cover these models strictly.

**Independent Test**: run the golden preflight and confirm every one of the 14 models has at least the
minimum number of pipeline-level fixtures. Run pipeline goldens on the Android emulator and the iOS
simulator and confirm the new fixtures pass against their references.

**Acceptance Scenarios**:

1. **Given** the fixture manifest, **When** preflight runs, **Then** GenderModel2, HairStyleModel4 and
   EyeColorModel3 each have at least 3 pipeline-level fixtures that are full-face photos with a face
   detected on Android arm64, Android x86_64 and iOS.
2. **Given** the new fixtures, **When** pipeline references are recorded, **Then** there are default
   (arm64, native app), x86_64 (native app on the x86_64 emulator, where outputs differ) and iOS (this app's
   iOS run) references, using 001's documented regeneration procedure, with no hand-edited values.
3. **Given** the selection, **When** it is reviewed, **Then** the feature's research.md lists each chosen
   photo, its dataset folder, its licence field, why it was chosen, and what the agent checked, under
   "Delegated reviews", and the manifest names the agent as approver.
4. **Given** a new pipeline fixture whose recorded top label leads the runner-up by no more than 001's
   tolerance (0.02), **When** fixtures are selected for end-to-end flows, **Then** it is not offered as an
   end-to-end fixture (003 Assumptions).
5. **Given** a model with no qualifying full-face photo in the dataset, **When** selection runs, **Then** it
   reports the model and the folders searched, and preflight fails rather than silently skipping.

---

### User Story 5 - Still-image fixtures are ready for 004 (Priority: P3)

004 says the shared fixture set gains a two-face image, a no-face image, a set covering all eight EXIF
orientations, a 50 MP image, a corrupt file and a transparent PNG. The maintainer wants them in the shared
set, with checksums in the manifest, so 004 can script them through its image source.

**Why this priority**: only 004 needs them, and they can also be added by 004 itself; adding them here keeps
fixture management in one place.

**Independent Test**: run preflight and confirm each listed fixture exists, matches its checksum and has the
property it is named for (orientation tag, pixel count, alpha channel, undecodable bytes).

**Acceptance Scenarios**:

1. **Given** the manifest, **When** preflight runs, **Then** it contains the six still-image fixture kinds
   listed above, each with a checksum and a stated purpose.
2. **Given** fixtures with no real person in them (no-face, corrupt, transparent, orientation set where
   possible), **When** they are generated, **Then** they are synthetic and reproducible by the same tool
   that makes 001's synthetic fixtures; face fixtures stay private, like the existing ones.
3. **Given** the release guard, **When** a production bundle is built, **Then** none of these fixtures is in
   it (001 FR-006 already checks fixture files; the new ones are covered automatically).

---

### User Story 6 - Pull requests start from a warm Android cache (Priority: P2)

Android build caches saved by feature branches cannot be used by other branches, and together they push the
repository past its 10 GB cache limit, which evicts main's cache. Pull requests then build cold. The
maintainer wants the Android build cache saved only from main, so every pull request restores main's warm
cache and the limit is not spent on caches nobody else can use.

**Why this priority**: it saves minutes on every pull request run and makes the 30-minute job limit safe,
but nothing is broken without it.

**Independent Test**: merge to main and confirm the main run saves the cache. Open a pull request and
confirm its run restores main's cache and saves nothing. Check the repository's cache list after a week of
pull requests and confirm no feature branch holds a build cache.

**Acceptance Scenarios**:

1. **Given** a run on main, **When** the Android build finishes (pass or fail), **Then** the build cache is
   saved if main has no cache for the current key.
2. **Given** a pull request run, **When** it starts, **Then** it restores the most recent matching cache
   from main, and **When** it finishes, **Then** it saves no build cache.
3. **Given** main's caches, **When** their total size is measured, **Then** it stays under the repository
   cache limit with room to spare (see SC-006), so main's cache is not evicted by its own saves.

---

### User Story 7 - The iOS job is fast again (Priority: P2)

The iOS job builds cold every time: the dependency (Pods) cache is restored and then deleted, because the
build regenerates the native project from scratch after the restore. Slow macOS runners pushed the job past
30 minutes three times, so 001 SC-003 was raised to 45 minutes for iOS on 2026-11-30. The maintainer wants a
cache that actually survives into the iOS build, the useless Pods cache fixed or removed, and the iOS job
back under 30 minutes.

**Why this priority**: every pull request waits for the iOS job, and macOS minutes are the most expensive.

**Independent Test**: run the iOS job twice on the same commit; on the second run confirm the cache was
restored and used (cache hit statistics in the log) and the job time. Compare against a run with the cache
deliberately missing.

**Acceptance Scenarios**:

1. **Given** a warm cache saved from main, **When** a pull request's iOS job runs, **Then** it restores the
   cache after the native project is generated (or in a place generation does not delete), and the build
   log shows the cache was used.
2. **Given** the Pods cache step, **When** this feature is done, **Then** it is either removed or restores
   into a location the build actually uses; no cache step restores files that are deleted before use.
3. **Given** a warm cache, **When** the iOS job runs, **Then** it finishes within the time in SC-007, and
   001 SC-003 is amended to "every CI job finishes in under 30 minutes with a warm cache; a cold iOS run
   finishes in under 45 minutes" once SC-007 is met.
4. **Given** no cache (first run, or a changed dependency set), **When** the iOS job runs, **Then** it still
   finishes within 45 minutes and saves the cache only if it is a main run.
5. **Given** the iOS cache, **When** golden and end-to-end results are compared with a cold build of the
   same commit, **Then** they are identical (the cache changes speed, not output).

---

### Edge Cases

- **16 KB check on a build with no native libraries for an architecture**: the check reports the
  architectures found and passes only if every library present is compatible; an empty package fails as
  "no native libraries found" (a broken build, not a pass).
- **A library that is 16 KB-aligned on arm64 but not on x86_64**: fails; every packaged architecture is
  checked, because emulators and Chromebooks use x86_64.
- **16 KB-page emulator image unavailable on the CI runner**: the 16 KB flow reports `not-run` with the
  reason and a CI annotation, never `pass`; the static 16 KB check still runs and still gates.
- **Release guard registry lists a surface whose module no longer exists**: the guard fails asking for the
  stale entry to be removed, so the registry cannot rot.
- **A marker string that also appears legitimately in production code**: registration fails if a marker is
  found in the production bundle of a build with the surface removed, so markers must be unique.
- **A test-only surface that is native code, not JavaScript** (for example a native test module): the
  guard also checks the release Android package and iOS app for registered markers when a release build is
  available, and reports `not-run` for that part otherwise, never `pass`.
- **A multi-face fixture whose face areas differ between Android and iOS detectors**: the near-tie rule
  applies per platform; a fixture near-tie on any platform is excluded from pipeline golden on all.
- **Dataset drive (E:\mldata) unavailable**: selection fails naming the missing path; CI never needs the
  dataset, because fixtures are fetched from the private store by checksum (001 FR-013).
- **A chosen photo has an unclear licence**: it is recorded with its licence field as-is (as 001 does) and
  stays private; it is never committed.
- **Main has no Android cache yet** (first run after this change, or evicted): pull requests build cold and
  still pass within the 30-minute limit; the next main run saves.
- **A pull request changes the dependency set**: it restores main's closest older cache and builds the
  difference; it does not save. The new cache appears after the merge's main run.
- **Concurrent main runs**: only one save per key succeeds; the other skips without failing the job.
- **iOS cache corrupted or from an older toolchain (Xcode change)**: the cache key includes the toolchain
  version so it misses cleanly; a cache that fails to apply falls back to a cold build rather than failing.

## Requirements *(mandatory)*

### Functional Requirements

**16 KB page size (002 FR-037, FR-038; 001 follow-up)**

- **FR-001**: The verify gate MUST include a check that inspects every native library in the packaged
  Android app, for every architecture it contains, and fails if any library is not compatible with 16 KB
  memory pages (its loadable segments are not aligned to at least 16 KB, or it is stored in the package in a
  way that prevents loading it in place). The package checked is the Android package CI already builds for
  the device checks; a locally built release package is also checked when one is present. CI builds no
  extra release package for this check.
- **FR-002**: A failure MUST name the library, the architecture, what was found (the alignment value or
  storage issue) and, where known, which dependency ships it.
- **FR-003**: The check's report MUST list every library and architecture inspected, so a pass is
  auditable.
- **FR-004**: The check MUST run in CI on every pull request that runs the Android build, and be part of the
  `gate` result. It MUST also run locally in full verify mode on any machine that can build Android.
- **FR-005**: CI MUST run the Android end-to-end smoke flow on a 16 KB-page Android emulator image, and the
  structure MUST allow later features' Android flows (002's live-camera flow first) to be added to that run.
  When no 16 KB-page image can start on the runner, the result is `not-run` with the reason, never `pass`.
- **FR-006**: Adding the 16 KB lane MUST NOT push any CI job past 001 SC-003's limits or the gate past
  45 minutes; if it would, it runs as its own parallel job.

**Release guard coverage (002 FR-040, 004 FR-020, 005 FR-028, 006 FR-032, 007 FR-075, 008 FR-032)**

- **FR-007**: The project MUST keep one committed registry of test-only surfaces. Each entry has: a name,
  the owning spec and requirement, the marker string(s) that prove its presence, and where its code lives.
  The fake frame source (001 FR-006) is the first entry.
- **FR-008**: The release guard MUST fail if any registered marker appears in the production bundle of
  either platform, naming the surface, its owning spec and the file it was found in. Its report MUST list
  every surface checked.
- **FR-009**: Every module in the test-only code area (`src/testing/`, which production builds replace with
  `src/testing-stub/`; stub files are production code and are not registered) MUST be covered by a
  registry entry; the gate MUST fail naming any module that is not, with instructions to register it.
- **FR-010**: The gate MUST fail on a registry entry whose code no longer exists, or whose marker does not
  appear in the test build (a marker that is never present proves nothing).
- **FR-011**: Pseudo-locales (008 FR-032), both the expanding one and the right-to-left one, MUST be covered
  as registry entries with their own markers, even though they are string data rather than code.
- **FR-012**: The registry MUST hold entries only for surfaces that exist on main. A feature that adds a
  test-only surface (002, 004, 005, 006, 007, 008) MUST register it in the same change; this feature
  registers those already on main when it is built and documents the procedure for the rest.
- **FR-013**: The procedure for adding a surface MUST be documented next to the release guard, with an
  example, so a later spec only has to say "register it".

**Near-tie multi-face fixtures (002 FR-041)**

- **FR-014**: For every pipeline-level fixture, the golden tooling MUST record the number of faces the
  detector finds and the areas of the two largest, per platform: Android arm64 (written by the native-app
  recorder alongside its references), Android x86_64 and iOS.
- **FR-015**: A pipeline-level fixture whose two largest faces are within 5% of each other's area on any
  platform MUST be excluded from pipeline-level golden, either by not selecting it or by a manifest flag
  with a stated reason. The gate MUST fail if an unflagged near-tie fixture is in the pipeline set.
- **FR-016**: The pipeline-level set MUST contain at least one multi-face fixture whose largest face is at
  least 20% larger in area than the next on every platform, so largest-face selection stays tested.
- **FR-017**: Pipeline-level golden MUST use the same face-selection rule as the app's core (002 FR-041),
  and the references for multi-face fixtures MUST describe the largest face.
- **FR-018**: The fixture selection tool MUST skip near-tie photos when proposing pipeline fixtures and say
  which it skipped and why.

**Pipeline fixtures for GenderModel2, HairStyleModel4 and EyeColorModel3 (001 follow-up; 003 FR-038)**

- **FR-019**: The fixture set MUST gain at least **3** pipeline-level fixtures each for GenderModel2,
  HairStyleModel4 and EyeColorModel3. Each MUST be a full photo containing a face (not a crop or an eye
  strip) on which the detector finds a face on Android arm64, Android x86_64 and iOS.
- **FR-020**: The photos MUST come from the maintainer's dataset (E:\mldata), from folders not used to train
  the model where such a split exists, following 001 FR-007 (images not committed; manifest with origin,
  licence field and checksum committed; images published to the private store).
- **FR-021**: Where a model has no uncropped originals with matching names, the selection MAY take full
  photos from another folder of the dataset (for example a photo whose face appears in the model's test
  split, or another model's pipeline originals), and MUST record which folder and why.
- **FR-022**: Fixture approval is a delegated review (constitution, Development Workflow): the coding agent
  approves the selection and records it in this feature's research.md under "Delegated reviews": each
  photo, its origin, what was checked (a single clear face or a clear largest face, a face detected on every
  platform, no near-tie, licence field noted, nothing offensive in the labels it would receive), and the
  decision. The manifest records the agent as approver.
- **FR-023**: Pipeline references for the new fixtures MUST be recorded with 001's documented regeneration
  procedure: the default set from the native app on arm64, the x86_64 set from the native app on an x86_64
  emulator where outputs differ, and the iOS set from this app's iOS run. No reference value may be
  edited by hand.
- **FR-024**: The recordings MUST include GenderModel2's and HairStyleModel4's outputs on the existing
  pipeline fixtures as well (003 FR-038), so 003's flows have recorded expected labels.
- **FR-025**: Each pipeline fixture's recorded top-label margin over the runner-up MUST be stored or
  derivable, and fixtures whose margin is not wider than 001's tolerance (0.02) MUST be marked as unsuitable
  for end-to-end assertions (003 Assumptions).
- **FR-026**: Preflight MUST fail if any of the 14 models has fewer pipeline-level fixtures than the minimum
  set for it, naming the model. The minimum is 3 for the three models above; for the others it is what
  001 already recorded (it may not decrease).

**Still-image fixtures (004 Assumptions)**

- **FR-027**: The shared fixture set MUST gain: a two-face photo (meeting FR-016 so it is not a near-tie), a
  no-face image (the existing synthetic checkerboard MAY serve), one image for each of the eight EXIF
  orientations, an image of at least 50 megapixels (generated reproducibly by upscaling an existing private
  face fixture, so it can be classified; it stays private), a corrupt (undecodable) image file, and a PNG with
  transparency.
- **FR-028**: Fixtures with no real face MUST be synthetic and generated reproducibly by the existing
  synthetic-fixture tool; fixtures with a real face follow FR-020.
- **FR-029**: Preflight MUST check each of these fixtures has the property it exists for (orientation tag
  value, pixel count, alpha channel present, decoding fails), not only its checksum.
- **FR-030**: These fixtures MUST be excluded from pipeline-level golden unless a reference is recorded for
  them; they exist for 004's flows.

**Gate extensibility**

- **FR-031**: The verify command MUST let a feature add a check (for example 003's display goldens or 008's
  catalogue checks) by registering it in one place, with the check then appearing in the summary, in fast
  or full mode as declared, and in the CI gate. This feature documents that procedure; it adds no feature
  checks of its own besides those above.

**Android build cache (001 follow-up)**

- **FR-032**: CI MUST save the Android build cache (Gradle caches) only from runs on main. Pull request
  runs MUST restore the most recent matching cache saved from main and MUST NOT save one.
- **FR-033**: The main run MUST save the cache whether the build passes or fails, as today, so a failed
  main build still leaves a warm cache.
- **FR-034**: The compiler cache used by the Android native build MAY keep its current behaviour, but the
  total size of all caches saved by main MUST stay within the budget in SC-006; if it does not, the
  compiler cache follows the same main-only rule.
- **FR-035**: Existing caches saved by feature branches MUST be removed once, after this change merges, so
  main's caches have room. This is a one-off maintenance step done by the agent through the hosting
  service's cache management, recorded in research.md.

**iOS build cache (001 SC-003 amendment follow-up)**

- **FR-036**: The iOS job MUST use a build cache that survives into the build. Any cache of files that the
  build regenerates or deletes after the restore (the current Pods cache, deleted by the clean native
  project generation) MUST be removed or moved so it is restored after generation or into a location
  generation does not delete.
- **FR-037**: The iOS cache MUST cover the slow part of the build (compiling the dependencies and React
  Native's native code). A compiler cache like the Android job's is the preferred first option; a cache of
  built dependency artefacts is acceptable if it is keyed so a dependency or toolchain change misses.
- **FR-038**: The iOS cache key MUST include the toolchain (Xcode) version, the target architecture and the
  dependency lock, so a stale cache is never applied. A cache that cannot be applied MUST fall back to a
  cold build, not a failed job.
- **FR-039**: The iOS cache MUST follow the same main-only save rule as FR-032.
- **FR-040**: The iOS job's log MUST show whether the cache was restored and how much of the build it
  served (for example hit statistics), so the maintainer can tell a warm run from a cold one.
- **FR-041**: When SC-007 is met, this feature MUST amend 001 SC-003 to "every CI job finishes in under
  30 minutes with a warm cache; a cold iOS run finishes in under 45 minutes". The iOS job's time limit
  stays at 45 minutes so a cold run can still finish. (Amended 2026-12-16: SC-007 no longer has a
  30-minute target, so this amendment of 001 SC-003 is not made; iOS stays at 45 minutes. 010 A-40.)
- **FR-042**: The cache MUST NOT change any result: golden and end-to-end results with a warm cache MUST
  equal those of a cold build of the same commit.

**General**

- **FR-043**: Every new check MUST be covered by deliberately planted failures, in the style of 001 SC-001,
  and each MUST fail naming its cause.
- **FR-044**: Every change to 001's spec text (SC-003, and FR-006/FR-007/FR-010 where this feature extends
  them) MUST be made as a dated amendment note in 001's spec, as earlier amendments were.
- **FR-045**: No fixture image, model file, credential or signing material is committed (Principle VI,
  001 FR-013).

### Key Entities

- **Native library report**: for one packaged Android app: each native library, its architecture, its
  segment alignment, how it is stored, and the pass or fail verdict.
- **Test-only surface**: a fake, scripting hook, test control or pseudo-locale that must never ship. It has
  a name, owning spec and requirement, marker string(s) and code location.
- **Fixture face census**: per pipeline-level fixture and platform, the number of faces found and the two
  largest areas; derives the near-tie flag.
- **Fixture** (extended from 001): adds level, models covered, near-tie flag and reason, top-label margin,
  end-to-end suitability, and for still-image fixtures the property it exists for.
- **Delegated review record**: an entry in research.md: what was reviewed, what was checked, the decision.
- **Build cache**: per platform: what it holds, its key parts, which branch may save it, and its size.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every planted defect is caught: a 4 KB-aligned native library, a compressed native library, a
  leak of each registered test-only surface into a production bundle (one plant per surface), an
  unregistered test-only module, a stale registry entry, an unflagged near-tie fixture, a model below its
  pipeline fixture minimum, and a still-image fixture without its property. Each makes the gate fail with
  the cause named. Zero are missed.
- **SC-002**: The Android smoke flow passes on a 16 KB-page emulator image in at least 19 of 20 consecutive
  CI runs on unchanged main (the same flakiness bar as 001 SC-005).
- **SC-003**: All 14 models have pipeline-level golden coverage on Android and iOS; GenderModel2,
  HairStyleModel4 and EyeColorModel3 each have at least 3 full-face pipeline fixtures, and all pass.
- **SC-004**: The pipeline-level set has zero near-tie fixtures in use and at least one multi-face fixture.
- **SC-005**: Over 10 consecutive pull request runs after a main run has saved its cache, every Android
  build restores main's cache (10 of 10), and no pull request run saves a build cache.
- **SC-006**: One week after this change merges, the total size of all repository caches is at most
  **8 GB** of the 10 GB limit, and main's Android and iOS caches are present.
- **SC-007**: With a warm cache, the iOS job finishes in under **30 minutes** in at least 9 of 10
  consecutive pull request runs, and a cold iOS run still finishes in under 45 minutes.
  (Amended 2026-12-16 by the maintainer, for a "just for fun" app on shared macOS runners: met when at
  least 80% of the counted iOS jobs that got a macOS runner finish within the iOS job's 45-minute limit.
  An iOS job that never got a runner is listed and not counted. The 30-minute warm target and research
  R-9 plan B's second set of runs are dropped; 001 SC-003 keeps 45 minutes for iOS. 010 research A-40.)
- **SC-008**: The full CI gate per pull request still finishes in under **45 minutes**, and no Android job
  exceeds 30 minutes, with the 16 KB lane included.
- **SC-009**: A later feature can add a test-only surface to the release guard, or a check to the gate, by
  following the documented procedure in under **10 minutes** of work, changing one registry entry.

## Assumptions

- **Order of building**: this feature may be built before or after some of 002 to 008. The release guard
  registry therefore covers what exists on main when it is built, and each later feature registers its own
  surfaces (FR-012). Nothing here depends on 002 to 008 being implemented.
- **Hosting service limits**: the repository cache limit is 10 GB, caches saved on a branch are visible only
  to that branch and its pull requests, and caches saved on main are visible to every pull request. These
  are the hosting service's documented rules, not design choices.
- **16 KB check method**: the check reads the packaged app's native libraries directly (segment alignment
  and storage), which needs no device; the plan chooses the tool. The emulator lane is in addition, as 002
  asks for both.
- **16 KB emulator image**: a 16 KB-page Android system image that runs on CI's x86_64 runners exists (one
  was used locally in 001: `google_apis_playstore_ps16k`); the plan picks the API level. If none boots on
  the runner, FR-005's `not-run` rule applies and the maintainer is told.
- **Dataset**: E:\mldata is available on the agent's machine, as it was for 001's selection. CI never reads
  it.
- **Recording**: native-app references are recorded on a 4 KB-page device or emulator (the native runtime
  cannot load on 16 KB pages, 001 research), using 001's existing recorder.
- **Minimum of 3**: three pipeline fixtures per newly covered model follows 001's smallest existing pipeline
  coverage that still gives 003's flows a choice of clear-margin fixtures; the model-level minimum of 5
  (001 SC-002) is unchanged.
- **iOS cache approach**: the task names a compiler cache, as the Android job uses, as the first option; the
  plan may choose another approach if it meets FR-036 to FR-042 and SC-007.
- **No new user-facing feature**: this feature changes only tests, fixtures, tooling and CI, so it adds no
  Maestro flow of its own beyond running the existing smoke flow on the 16 KB image (Principle V).
- **Delegated reviews**: fixture approval is delegated to the agent under constitution 1.3.0; nothing here
  needs credentials, store accounts, money or legal sign-off. Deleting branch caches uses the hosting
  service with the agent's existing access.
