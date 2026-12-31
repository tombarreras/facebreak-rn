# Feature Specification: Test & CI Foundation

**Feature Branch**: `001-test-ci-foundation`

**Created**: 2026-11-24

**Status**: Draft

**Input**: User description: "Test and CI foundation for the FaceBreak React Native / Expo rewrite
(feature 0, before any user-facing feature). Goal: make unattended, agent-driven development safe
by giving every later feature a trustworthy automated verification gate."

## Overview

FaceBreak is being rebuilt as a cross-platform app, and most of the work will be done by coding
agents running unattended. Agents report "done" based on automated checks. If those checks are
weak, the agents will ship broken work, and the person checking it won't know.

This feature builds no user-facing functionality. It delivers the **verification gate** that every
later feature is judged by:
- an app skeleton
- a camera input that tests can control
- reference outputs ("golden outputs") taken from the shipping Android app
- an end-to-end smoke test
- a single verify command
- CI that blocks merging until everything passes

The tools named here (Jest, Maestro, Expo, GitHub Actions) are required by the project
constitution. They are fixed constraints, not design choices made in this spec.

## User Scenarios & Testing *(mandatory)*

The "users" of this feature are the **coding agent** that implements later features and the
**maintainer**, who reviews and spot-checks the work.

### User Story 1 - One command decides "done" (Priority: P1)

A coding agent finishing a task runs one verify command. The command runs every check that
applies: type check, lint, unit tests, golden-output tests and end-to-end flows. It reports a
clear pass or fail. On failure, the output names the failing check and the failing test, so the
agent can fix it without a human.

**Why this priority**: the whole unattended workflow depends on this gate. Without it, nothing
else in this feature matters.

**Independent Test**: run the verify command on the clean skeleton and confirm it passes. Then
add a deliberate failure to each kind of check, one at a time, and confirm that each one makes
the command exit with a failure and names the cause.

**Acceptance Scenarios**:

1. **Given** a clean checkout with models available, **When** the verify command runs, **Then**
   every check runs and the command exits successfully.
2. **Given** a type error, lint violation, failing unit test, golden-output mismatch or failing
   end-to-end flow, **When** the verify command runs, **Then** it exits with a failure, and its
   output names which check failed and why.
3. **Given** one check fails early, **When** the verify command runs, **Then** it reports a
   failure overall, and it still reports the results of the other checks rather than stopping at
   the first failure.

---

### User Story 2 - Golden outputs match the shipping app (Priority: P1)

The maintainer needs confidence that the new app classifies faces the same way the Android app
that users have today does. A fixed set of face images has reference outputs recorded from the
native Android app. Every model in the new app is checked against those outputs.

**Why this priority**: this is the only objective check of model correctness. An agent cannot
judge by itself whether "Character Flaws" results are right. It can only match the original
app.

**Independent Test**: run the golden tests against the reference outputs. Then change one
model's preprocessing slightly, confirm the test fails, and confirm the failure names the model,
the image and the size of the difference.

**Acceptance Scenarios**:

1. **Given** the fixture images and the recorded reference outputs, **When** golden tests run,
   **Then** each model's top label matches the reference exactly. Each score is within the
   tolerance stated in FR-009.
2. **Given** the model files are missing (for example, a fresh clone without access to the
   private source), **When** golden tests run, **Then** they **fail** with a message explaining
   how to get the models. They never skip or pass silently.
3. **Given** a model is deliberately retrained or replaced, **When** the maintainer regenerates
   the reference outputs with the documented procedure, **Then** the new outputs appear as a
   reviewable change that can be compared line by line, not as an opaque blob.

---

### User Story 3 - Camera features are testable without a camera (Priority: P1)

Every later feature uses camera frames. Tests, emulators, simulators and CI have no real camera
facing a real face. The app gets frames through a single camera source that can be swapped. In
test and development builds, a fake source replays fixture images or image sequences. Release
builds always use the real camera.

**Why this priority**: without this, no camera feature can be tested end to end, and the
constitution's end-to-end principle can't be met.

**Independent Test**: launch a test build with the fake source set to a known fixture image.
Confirm the app receives exactly that image's frames. Confirm that a release build contains no
way to turn on the fake source.

**Acceptance Scenarios**:

1. **Given** a test build that uses the fake source with a chosen fixture, **When** the app
   starts, **Then** the pipeline receives frames from that fixture, in order. Sequences loop
   unless told to stop.
2. **Given** a release build, **When** it is inspected or launched, **Then** the fake source
   cannot be turned on. Fixture images don't need to be bundled in it.
3. **Given** the fake source is asked for a fixture that doesn't exist, **When** the app starts,
   **Then** it fails visibly with the missing fixture's name, rather than showing a blank camera.

---

### User Story 4 - End-to-end smoke flow on both platforms (Priority: P2)

An end-to-end flow launches the app with the fake camera on an Android emulator and an iOS
simulator, and confirms the app reaches its main screen. This proves the whole chain works on
both platforms: build, install, launch, fake camera. Later features add their own flows on top
of it.

**Why this priority**: it's needed before any feature work, but it builds on Stories 1 and 3.

**Independent Test**: run the smoke flow on each platform. Confirm it passes, and that it
produces screenshots and a screen recording.

**Acceptance Scenarios**:

1. **Given** a test build, **When** the smoke flow runs on an Android emulator, **Then** it
   reaches the main screen and passes.
2. **Given** a test build, **When** the smoke flow runs on an iOS simulator, **Then** it reaches
   the main screen and passes.
3. **Given** the app crashes or hangs at launch, **When** the smoke flow runs, **Then** it fails
   within the time limit in FR-016 and keeps the screenshots and logs from the failure.

---

### User Story 5 - CI blocks unverified merges and saves artifacts for spot checks (Priority: P2)

Every pull request runs the full verification gate in CI. Merging to the main branch is only
possible when it passes. CI saves the end-to-end screenshots and recordings as downloadable
artifacts, so the maintainer can spot-check a feature in a few minutes without building it.

**Why this priority**: this turns the gate from something agents should run into something
they cannot get around.

**Independent Test**: open a pull request with a deliberately failing test and confirm merging
is blocked. Fix it, confirm CI passes and merging is allowed, and confirm the artifacts can be
downloaded.

**Acceptance Scenarios**:

1. **Given** a pull request where any check fails, **When** CI finishes, **Then** the pull
   request cannot be merged to main.
2. **Given** a pull request where every check passes, **When** CI finishes, **Then** merging is
   allowed, and screenshots and recordings for each platform are attached to the run.
3. **Given** anyone, agent or human, tries to push directly to main, **When** the push is
   attempted, **Then** it is rejected.

---

### Edge Cases

- **Models unavailable in CI**, for example from a fork without secret access: golden tests
  fail with a clear "models unavailable" message. A missing model never counts as a pass.
- **Reference outputs are stale** after a model file changes: the golden test detects that the
  model no longer matches the one the reference was recorded with, and fails with a message
  saying the reference needs regenerating.
- **Small numeric differences** between the Android reference runtime and the new app's
  runtime on each platform: these are absorbed by the stated tolerance. Differences beyond it
  fail.
- **The face detector differs** between the native app (Google's ML Kit) and the new app:
  model-level golden tests run on pre-cropped face images, so detector differences can't hide
  or cause model mismatches. See FR-010.
- **Flaky end-to-end runs** caused by emulator start-up: retries are limited and recorded.
  A flow that passes only on retry is reported as flaky, not silently counted as a pass.
- **A secret is accidentally added** to a commit: CI rejects the pull request.

## Requirements *(mandatory)*

### Functional Requirements

**App skeleton & core**

- **FR-001**: The project MUST contain a minimal app that builds and launches on iOS and Android
  and shows a placeholder main screen with a stable identifier that end-to-end flows can find.
- **FR-002**: The project MUST contain a core logic package that doesn't depend on the mobile
  platform. Its tests MUST run on a developer machine or in CI without an emulator, simulator or
  device.
- **FR-003**: Platform-independence of the core package MUST be enforced automatically. A core
  file that imports mobile-platform code MUST fail the verify command.

**Camera frame source**

- **FR-004**: The app MUST receive camera frames through one frame-source interface, with a
  real-camera version and a fake version.
- **FR-005**: The fake source MUST replay a single still image or an ordered image sequence
  from fixtures, chosen at launch by test or development configuration.
- **FR-006**: Release builds MUST NOT be able to turn on the fake source. This MUST be checked
  automatically.
  (Amended 2026-11-30 by 009 FR-007 to FR-013: the check now covers every test-only surface, not only
  the fake source. Each surface is registered in `scripts/verify/release-guard/surfaces.json` with a
  marker that must be present in the test bundle and absent from the production bundle; see
  `scripts/verify/release-guard/README.md`.)

**Golden-output testing**

- **FR-007**: The project MUST define a fixed, versioned set of face fixture images that covers
  every model, taken from the maintainer's dataset:
  - **Model-level fixtures** come from each model's held-out test split (the `*_cropped_test`
    folders), so they were never used in training.
  - **Pipeline-level fixtures** come from the matching uncropped photos.
  - The fixture **images** MUST NOT be committed. They are real people's photos, and the tests
    attach labels such as ancestry and "character flaws" to them.
  - A **manifest** of fixture IDs, their dataset of origin and checksums MUST be committed.
  (Amended 2026-12-01 by 009 FR-019 to FR-027, delivered in 010: GenderModel2, HairStyleModel4 and
  EyeColorModel3 gained pipeline-level fixtures (`gender/`, `hair-style/` and `eye-color/pipeline-*`);
  where a model has no matching uncropped photo in its own folder the manifest's `origin.folder` names
  the folder used instead (EyeColorModel3 uses `features`, 009 A-9). GenderModel2 and HairStyleModel4
  also run on every other pipeline fixture (009 FR-024). A fixture may carry its own `approvedBy`,
  which overrides the manifest-level approver; fixtures chosen under a delegated review name
  `claude (delegated by tombarreras)`. A third level, `still`, lists private still images for 004
  (`still/50mp`, `still/two-faces`) with the property each must have; see 009 FR-027 to FR-030.)
- **FR-008**: For each fixture and each model, the project MUST store reference outputs (labels
  and scores) recorded from the native Android FaceBreak app, together with an identifier (a
  checksum) of the exact model file that produced them.
- **FR-009**: Golden tests MUST require the top label to match exactly, and each reported score
  to be within **±0.02 absolute** of the reference.
- **FR-010**: There MUST be two levels of golden test:
  - **Model level**, on pre-cropped face images, held to FR-009. This is strict.
  - **Pipeline level**, on full photos including face detection, requiring only that the top
    label matches. This is looser, because the face detector differs from the native app's.
  - Outputs differ between CPU architectures by more than FR-009 allows, so references are kept
    per architecture: the default set is recorded on an arm64 phone, and CI's x86_64 emulator
    is compared with an x86_64 set where its outputs differ (research A-49). Golden accuracy
    matters less than repeatability for this app, so the x86_64 emulator is CI's golden device.
  - iOS has no native app to record from, and ML Kit for iOS is a different detector, so iOS
    pipeline references are recorded from this app's own iOS CI run and guard against drift;
    iOS parity with the native app is held at model level (research A-50).
  - (Amended 2026-11-30 by 009 FR-014 to FR-018: every pipeline-level output also records a face
    census, `faceCount` and the two largest `faceAreas`, on every platform. A fixture whose two
    largest faces are within 5% of each other is a near-tie and must be excluded from pipeline
    golden (`pipelineExcluded`), and at least one pipeline fixture must have a largest face at least
    20% larger than the next on every platform; `golden-preflight` checks both.)
  - (Amended 2026-12-15: the golden tests check that the port matches the native app, not that
    the models are right, and this is a "just for fun" app. An exact top label at pipeline level
    turned close calls into coin flips: in CI run 48303084409, HairStyleModel4 on
    `gender/pipeline-02` led by 0.035 in the x86_64 reference and flipped on the same input.
    Pipeline level now passes a different top label when the expected and actual labels are
    within **0.10** of each other in both the reference and the device result (a close call,
    named in the report). It also fails any score more than **0.15** from the reference, top label
    or not, so a port bug such as a bad crop, normalization or label order still fails. Model
    level is unchanged and keeps FR-009 exactly. See 010 research A-35.)
- **FR-011**: The project MUST include a documented, repeatable way to regenerate the reference
  outputs from the native Android app. The output MUST be text that can be compared line by
  line.
- **FR-012**: When model files are missing or don't match the recorded checksum, golden tests
  MUST fail with an explanation of the cause and how to fix it. They MUST NOT skip.
- **FR-013**: Model files and fixture images MUST NOT be committed to this repository. They
  MUST be fetched from the private source using credentials kept outside the repository, and
  checked against the committed checksums. A missing or mismatched fixture is treated like a
  missing model (FR-012).

**End-to-end**

- **FR-014**: There MUST be an end-to-end smoke flow that launches the test build with the fake
  source and confirms the placeholder main screen appears.
- **FR-015**: The smoke flow MUST run on an Android emulator and an iOS simulator.
  (Amended 2026-12-30, 010 A-52: Android runs every end-to-end flow. iOS runs only the flows tagged
  `ios`: `smoke`, `share-live` and `locale-hebrew-per-app`. This also applies to FR-017, FR-020 and
  to later features' flows. iOS builds and golden checks are unchanged.)
- **FR-016**: End-to-end flows MUST fail within **3 minutes** when the app doesn't reach the
  expected state. They MUST capture screenshots and a screen recording whether they pass or fail.
  (Amended 2026-12-01: on iOS the harness ceiling per flow attempt is **6 minutes**, because Maestro's
  XCTest driver start-up and the clearState reinstall add 2 to 3 minutes on slow macOS runners. The
  flows' own waits still fail a stuck app within 3 minutes of launch. Android keeps 3 minutes.)
  (2026-12-17, 010 T069: the iOS ceiling stays at 6 minutes. Over the 10 counted runs of PR #7, iOS
  attempts took up to 231 s, above 3 minutes; 009 research "Counted-run metrics".)

**Verify gate**

- **FR-017**: One verify command MUST run the type check, lint, unit tests, both golden-test
  levels and the end-to-end flows. It MUST exit with a failure if any of them fail.
- **FR-018**: The verify command MUST print a summary listing each check and its result, and
  for each failure, where to find the details.
- **FR-019**: The verify command MUST support a fast mode without end-to-end flows, for quick
  checks while working. Only the full mode can decide that a task is done. On a machine that
  can't run the iOS simulator, the full mode MUST say that iOS checks were not run locally,
  instead of reporting them as passed.

**CI & repository protection**

- **FR-020**: CI MUST run the full verify gate on both platforms for every pull request to main
  before it can be merged. Android runs on every push to a pull request, and on main after each merge
  (amended 2026-11-26: pushes to feature branches are covered by their pull request run, so they
  are not run twice). iOS end-to-end MAY wait until the pull
  request is marked ready for review, to limit macOS runner cost. A change in which every file is
  documentation (Markdown) skips the Android and iOS device jobs; the static checks still run, and
  the gate passes on them (amended 2026-11-29). Anything CI cannot classify runs the full gate.
  Amended 2026-12-17 (010 A-48): the gate blocks on real iOS results only. An iOS job cancelled by
  its time limit or for want of a macOS runner, or one whose only failures are simulator commands
  timing out, passes the gate with a warning. A golden mismatch, a failing e2e flow, a build failure
  or any failure CI cannot classify still fails it.
  Amended 2026-12-30 (010 A-53): a real failure recorded before the iOS time limit also fails the gate.
  Maestro's iOS driver not starting counts as a runner problem, so it only warns.
- **FR-021**: Changes reach main only through pull requests with green CI. The hosting plan
  doesn't enforce this on a private repository, so it MUST be enforced on the agent side:
  - the coding agent's permission rules deny pushing to main, force-pushing, and merging with
    `--admin` or `--auto`
  - a committed local pre-push hook rejects pushes to main
  - a pull request merges only after its CI gate is green, which GitHub also enforces (main
    requires the `gate` check). The agent merges its own feature pull requests under the
    constitution's autopilot conditions (v1.3.0); otherwise the maintainer merges.
- **FR-022**: CI MUST attach end-to-end screenshots, recordings and failure logs to every run.
  They MUST be kept for at least **14 days**.
- **FR-023**: CI MUST scan each pull request for committed secrets: private keys, keystores,
  provisioning profiles, credential files and API keys. If it finds one, the pull request MUST
  fail.
- **FR-024**: Signing material and credentials MUST come only from the CI or build service's
  secret storage.

### Key Entities

- **Fixture image**: a face image used as test input. Attributes are its source and license,
  plus whether it is pre-cropped (model level) or a full photo (pipeline level).
- **Reference output**: for each fixture and model, the expected labels and scores, the checksum
  of the model file that produced them, and when and how they were recorded.
- **Model file**: a classifier model from the private source, identified by name and checksum.
- **Verify result**: each check with its pass, fail or flaky status, plus links to the details.
- **CI artifact**: screenshots, screen recordings and logs from one CI run, for each platform.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every deliberately added failure is caught. The checks cover a type error, a lint
  violation, a failing unit test, a golden mismatch, a missing model, a core file importing
  platform code, and a failing end-to-end flow. Each one makes the verify command fail, with
  the cause named. Zero are missed.
- **SC-002**: Every model has model-level golden coverage, with at least **5 fixtures per
  model**, and the new app passes it on both platforms.
- **SC-003**: The fast verify mode finishes in under **2 minutes** on a typical developer
  machine. Every CI job finishes in under **30 minutes**, except the iOS job, which finishes in
  under **45 minutes**. The full CI gate finishes in under **45 minutes** per pull request (the
  Android build and the Android device checks run as consecutive jobs, in parallel with iOS).
  (Amended 2026-11-30: the iOS job builds cold on every run, because `expo prebuild --clean`
  discards the restored Pods. Slow macOS runners pushed it past 30 minutes three times on PR #5.
  Caching the iOS build properly is follow-up work.)
  (Amended 2026-12-16: the iOS job keeps its 45-minute limit for good. 009 SC-007 now asks only that at
  least 80% of iOS jobs that get a macOS runner finish within it; the 30-minute iOS target is dropped
  for this "just for fun" app. 010 research A-40.)
- **SC-004**: The maintainer can spot-check a pull request's end-to-end results from CI
  artifacts in under **5 minutes**, without building the app.
- **SC-005**: Over 20 consecutive CI runs of an unchanged main branch, the smoke flow fails
  falsely in **at most 1 run**.
- **SC-006**: Nothing gets merged to main without a green gate, and no secret ever gets
  committed.

## Assumptions

- **The repository is private for now** and may be made public later as a portfolio piece.
  FR-007 (fixture licensing) and FR-013 (models kept out of the repository) still apply, so
  making it public needs no clean-up of the history. Model files come from the existing private
  repository.
- **No paid GitHub plan.** The hosting service won't enforce branch protection on the private
  repository, so FR-021 relies on the agent's permission rules, a pre-push hook and the
  maintainer's confirmation of every merge. A person with write access could still bypass it, which is
  acceptable for a single-maintainer project.
- **CI minutes**:
  - macOS runners, needed for the iOS simulator, use paid minutes at 10 times the Linux rate
    on private repositories.
  - Android checks run on Linux runners on every pull request push.
  - iOS end-to-end runs only once a pull request is marked ready for review, not on drafts or
    intermediate pushes. It is still required before merging (FR-020).
- **Local verification runs on Windows**, so the maintainer's machine and local agent loops can
  run the full gate for Android only. CI is the only place the iOS part runs. A task counts as
  done when the local full verify passes and the CI gate passes.
- **The native Android app is the reference.** The reference outputs come from its current
  direct TFLite runner, which gives results identical to the shipping v1.54 build, so it is
  trusted as correct.
- **Face fixtures** come from the maintainer's dataset at `E:\mldata`, which was gathered with
  Bing image search's license filter. That filter is a best effort, not a guarantee, and the
  images have no per-image license records. This is one more reason the images stay out of the
  repository (FR-007) and are only used privately for testing. The fixture selection is
  approved once, by the maintainer or, under the constitution's delegated reviews (v1.3.0), by
  the coding agent, which records what it checked.
- **The ±0.02 score tolerance** is a starting value. It may be tightened once the real
  differences between runtimes are measured, through a spec amendment.
- **iOS builds and simulator runs** use cloud macOS infrastructure from CI or the build
  service, so the maintainer doesn't need a Mac.
- **Repository protection** is enforced on the agent side, as FR-021 describes, because the
  hosting plan cannot enforce branch protection on a private repository. Setting up that
  protection (the agent's permission rules and the pre-push hook) is part of this feature. If
  the repository later moves to a plan that supports branch protection, or is made public, the
  maintainer may also turn it on at the hosting service.
- **Out of scope**: classification UI, the real model features, purchases, settings, release
  signing and store submission.
