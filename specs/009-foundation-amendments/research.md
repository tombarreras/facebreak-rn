# Research: Foundation amendments (009)

This file records the decisions behind [plan.md](plan.md). Decisions (R-n) state what was chosen, why,
and what else was considered. Assumptions (A-n) are choices the agent made without a human, as the
constitution's Autopilot rule requires. A-1 to A-5 were made in the clarify stage; A-6 onwards in the
plan stage (2026-11-30).

## Assumptions

Decisions made by the agent during the unattended clarify stage (2026-11-30). Each is also recorded in
spec.md under "Clarifications".

- **A-1 16 KB check target**: the check inspects the Android package CI already builds for the device
  checks, plus a local release package when one exists. No extra release build is added to CI, because
  native libraries are the same across build variants and an extra build would cost CI time (FR-006).
  Source: spec US1 independent test, 001 CI layout.
- **A-2 001 SC-003 wording after SC-007 is met**: "every CI job finishes in under 30 minutes with a warm
  cache; a cold iOS run finishes in under 45 minutes". The iOS job timeout stays at 45 minutes so cold runs
  (first run, dependency change, eviction) do not fail. This removes the contradiction between FR-041's
  original "every job under 30 minutes" and US7 scenario 4 / SC-007's cold-run limit. Source: spec SC-007.
- **A-3 Face census platforms**: recorded on Android arm64, Android x86_64 and iOS, i.e. every platform
  that has pipeline references. The existing references (for example
  golden/references/pipeline/FaceShapeModel1000d.json) record only `faceFound`, so the recorder in
  tools/golden-recorder must also write the face count and the two largest face areas. The native app
  itself is not modified. Source: 001 per-architecture golden layout (001 spec, research A-49).
- **A-4 Test-only code area**: `src/testing/`. metro.config.js replaces every module under it with the
  same-named file in `src/testing-stub/` for production builds, so stubs are production code and need no
  registry entry. Source: 001 code.
- **A-5 50 MP fixture**: generated reproducibly by upscaling an existing private face fixture, so 004 can
  classify it (004 Edge Cases, SC-001, SC-003 require 50 MP photos to be shown and classified). Because it
  contains a real face it stays private and is published to the private store like other face fixtures.

Plan-stage assumptions (2026-11-30):

- **A-6 What is on main**: only 001 is implemented. 002 to 008 have specs but no code, so the registry
  starts with the test-only surfaces 001 built (fake frame source, golden runner, bundled test asset
  maps). Every other surface in the spec's table is registered by its own feature (FR-012). Checked with
  `git ls-files src/testing` on this branch: `fake-frame-source.ts`, `fixture-assets.ts`,
  `golden-runner.ts`, plus the generated `fixtures.generated.ts` and `models.generated.ts`.
- **A-7 Repository visibility and CI cost**: `tombarreras/facebreak-rn` and the native
  `tombarreras/facebreak` are both public (checked with `gh repo view`), so standard GitHub-hosted runners,
  macOS included, cost nothing. Running a short iOS job on pushes to main (R-9) is therefore not a money
  question for the maintainer. The 10 GB repository cache limit still applies.
- **A-8 GenderModel2 and HairStyleModel4 originals exist**: 001 found "no uncropped originals with
  matching names" because the cropped test files carry a crop-mode prefix (`body_…`, `shoulders_…`) that
  the originals do not. Stripping the prefix matches 40 of 40 sampled files for both
  (`gender_cropped_2026_test/Female/body_<uuid>.jpg` → `gender/Female/<uuid>.jpg`,
  `features-hair_cropped_test/Afro/shoulders_<uuid>.jpg` → `features-hair/Afro/<uuid>.jpg`). The selector
  strips known prefixes (`body_`, `shoulders_`, `face_`, `eyes_`) before looking for the original. These
  originals are in the model's held-out test split, so FR-020's "not used to train" holds.
- **A-9 EyeColorModel3 full photos**: `features-eyes/<label>/` holds 232x73-style eye strips (no face for
  any detector), which is why 001 removed them. The full photos are in `E:\mldata\features\<label>\`
  (for example `features/Blue Eyes/…` is 1200x800), and between 20 and 42 of the 54 files per label in the
  held-out `features-eyes_test/<label>/` have a same-named original there. The selector uses
  `features` as the EyeColorModel3 pipeline folder (FR-021: other folder, recorded in the manifest's
  `origin.folder` and in Delegated reviews). Only files whose name is in the held-out test split are
  candidates, so FR-020 holds. Labels used: Blue, Brown, Green, Grey and Closed Eyes, matching the model.
- **A-10 Where the arm64 (default) references come from**: 001 recorded the default set on an arm64
  phone (SM-A546U1, API 36). The dev machine has no adb on PATH and only a 16 KB-page emulator image,
  on which the native runtime cannot load (001 research, T096 attempt), and installing another system
  image is a machine-level change this pipeline may not make. So recording uses, in this order:
  1. an arm64 phone attached over adb (`platform-tools/adb devices` from the Android SDK), with
     001's `npm run golden:record`;
  2. otherwise the new manual CI workflow `record-references` (R-7), which runs the same recorder on a
     4 KB-page emulator in CI: x86_64 on `ubuntu-24.04` for the x86_64 set, and arm64-v8a on
     `ubuntu-24.04-arm` for the default set. The device field in the references names what was used.
  If the arm64 emulator cannot boot on the arm runner, the default set cannot be recorded without a
  phone; the implement stage then reports that one step as blocked, naming the maintainer action
  ("attach the arm64 phone and run `npm run golden:record`"), and does not weaken preflight.
  Values that move because the recording device changed are called out in the commit (Principle IV).
- **A-11 Census units**: the face area is the bounding-box width times height in pixels of the fixture
  image as stored (longest side ≤ 512), as ML Kit reports it on each platform. Areas are integers. The
  near-tie test is `second >= 0.95 * largest` (the two are within 5% of each other); "clear" is
  `largest >= 1.2 * second` (FR-016). Fixtures with one face have no second area and are never near-ties.
- **A-12 Pipeline minimums**: the per-model minimum is the count 001 left in the manifest (AgeModel5 3,
  AncestryModel9 2, CharacterModel4 2, CharacterFlawsModel3 1, EmotionsModel1600 3, EyebrowsModel 3,
  FaceShapeModel1000d 3, FeaturesFaceModel5 3, HairColorModel8 3, HeadwearModel3 3, JawModel5 3) and 3
  for GenderModel2, HairStyleModel4 and EyeColorModel3. Fixtures excluded from pipeline golden (near-tie)
  do not count. The table lives in the core next to `MIN_MODEL_FIXTURES`, and a unit test pins it so it
  cannot decrease silently.
- **A-13 Still-image fixtures have their own level**: the manifest gains level `still`, with ids
  `still/<name>`, no model list, no 512-pixel limit, and a `property` the preflight verifies. The golden
  runner and the comparator ignore this level (FR-030). Synthetic still images (no person) are committed
  under `fixtures/synthetic/still/` and listed in `fixtures/synthetic/synthetic.json`, like 001's
  synthetic fixtures; the real-face ones (two faces, 50 MP) are private and listed in
  `golden/fixtures.manifest.json`.
- **A-14 EXIF orientation set is synthetic**: eight small JPEGs of an asymmetric arrow pattern (so a wrong
  rotation is visible), one per EXIF orientation 1 to 8, written by `generate-synthetic.ts` with sharp.
  004 can test upright display with them; face-after-rotation coverage comes from 004's own flows on the
  private two-face photo if it needs it.
- **A-15 The two-face photo doubles as the multi-face pipeline fixture**: one two-face photo is chosen so
  that its largest face is at least 20% larger than the second on all three platforms. It is a pipeline
  fixture (level `pipeline`, for the models whose originals folder it comes from) and is referenced by the
  still-image list for 004, so FR-016 and FR-027 share one photo. Its `still` entry points at the same
  private file.
- **A-16 Fixture selection is checked visually by the agent**: the dev machine cannot run ML Kit, so the
  selector cannot detect faces itself. The agent views each candidate image (it can read images) and the
  contact sheet, and the census from the first recording is the final check: any near-tie or no-face
  result sends the selector back with `--census` (R-6) to skip that photo.
- **A-17 Margins are derived, not stored**: the top-label margin (FR-025) is computed by a core function
  from the recorded scores, per reference set; a fixture is end-to-end suitable only if its margin is
  greater than 0.02 in every set. Storing it would duplicate recorded values that could drift apart.
- **A-18 16 KB emulator image**: `system-images;android-35;google_apis_ps16k;x86_64`, the first API level
  with a 16 KB x86_64 image, next to the existing API 35 lane. The lane first reads `getconf PAGE_SIZE`
  through adb and fails if it is not 16384, so a misconfigured image can never pass as 16 KB. If the image
  cannot be installed or booted, the check is `not-run` with a CI annotation (FR-005).
- **A-19 Arm64 libraries in CI**: CI builds the test APK for x86_64 only (001: all four ABIs exceeded the
  job limit), so the packaged-APK check sees only x86_64. Phones run arm64, so the check also inspects
  every prebuilt native library that the app's resolved Android dependencies (AARs) ship, for every ABI,
  which covers TFLite, ML Kit and the other prebuilt libraries. Libraries compiled from source by the
  build (React Native, Nitro, the C++ of fast-tflite) are checked for arm64 in local full verify, which
  builds all ABIs; in CI their x86_64 builds are checked, which use the same NDK flags.
- **A-20 Old 001 SC-003 note**: the iOS 45-minute timeout comment in ci.yml is updated with the 009
  amendment once SC-007 is measured; until then it stays.
- **A-21 One-off cache cleanup timing**: FR-035 asks for the feature-branch caches to be deleted once,
  after the change merges. Merging happens only in the pipeline's Merge stage, so the cleanup is a task
  for the first implement run after this PR's first green run with the new workflow: from then on, the
  PR's own runs save nothing, so deleting before merge has the same effect. It is repeated (idempotently)
  by the main-only prune step on main's first run after merge. Recorded here when done.

Implement-stage assumptions (2026-11-30):

- **A-22 Dependencies outside a `--job`**: with `--job`, a dependency that runs in another CI job is
  satisfied when its output exists: `build-android` leaves `artifacts/build/android/app-test.apk`,
  `build-ios` leaves `artifacts/build/ios/DerivedData`. `golden-preflight` leaves no file the
  `android` job can see (each job starts on a fresh runner and the verify folder is reset per run), so
  it is treated as satisfied: it gates `android-build`, which the `android` job needs. A `--job` run
  is never a completion gate, and `--job` implies full mode (with the job's platform).
- **A-23 Starting point (T001)**: `npm ci`, `npm run assets:fetch` (113 assets up to date) and
  `npm run verify:fast` passed on this branch before any change (`secrets` is `not-run`: gitleaks is
  not installed on the dev machine). `git ls-files src/testing` matches A-6; the two generated maps
  exist in the working tree and are gitignored, as A-6 says.
- **A-24 Each job prunes its own cache prefixes**: the contract's example prunes `gradle-,ccache-,ios-`
  in one step, but `android-build` cannot know the Xcode version in the iOS keys and would delete
  main's iOS caches. So `android-build` prunes `gradle-Linux-` and `ccache-Linux-` (keeping its two
  current keys) and the iOS warm run prunes `ios-ccache-` and `ios-pods-` (keeping its two). Both
  also delete every cache whose ref is not `refs/heads/main` (setup-node's npm caches excepted), so
  FR-035's cleanup repeats on every main run.
- **A-25 The synthetic no-face fixture has no machine-checked property**: `synthetic/checkerboard`
  (a black and white checkerboard, 001) is the no-face still for 004. A `faces: 0` property can only
  be measured by ML Kit, which neither the dev machine nor preflight can run, and the checkerboard
  is not a pipeline fixture, so it has no census. It is therefore listed as before, and only the
  still images whose property sharp can measure (orientation, pixels, alpha, decodability) or whose
  census exists (`still/two-faces` through `sharesFileWith`) carry a `property`.
- **A-26 Recording needs record-references.yml on main**: GitHub dispatches a `workflow_dispatch`
  workflow only when the file exists on the default branch, and the recording jobs are the only
  way to record the x86_64 and arm64 sets without the maintainer's phone (A-10). The new pipeline
  fixtures cannot land before their references (preflight's reference coverage fails on a manifest
  fixture without references, and the census rules switch on in the same commit, T079). Decision:
  this pull request lands everything except the new fixtures, the recording round and the 001
  FR-007 note (T077, T079 to T081, T089); the census rules stay switched off
  (`CENSUS_RULES_ENABLED = false`), so main never sees a failing or weakened preflight. Those tasks
  run in a follow-up pull request once `record-references.yml` is on main. No maintainer action is
  needed for it. (Review, 2026-11-30: the reviewers judged this deferral not to be a maintainer-only
  blocker. It cannot be closed from the review-fix stage either: record-references.yml is not on the
  remote branch, this stage may not push, and workflow_dispatch needs the file on main. The open
  items are T077, T079, T080, T081 and the still/two-faces half of T089; they are reported as
  blockers of the review-fix stage so that 009 is not closed with them open. still/50mp no longer
  waits, see A-32.)
- **A-27 Prebuilt npm libraries are checked too**: `.so` files that npm packages ship under their
  `android/` folders (build outputs excluded) are checked with source `npm` (storage `n/a`), and
  attribute APK libraries of the same name and ABI. None exist on this branch (scan: 0 files).
- **A-28 Selector behaviour kept from 001**: a full selection still takes pipeline originals only
  from the model-level picks (001's rule, and the 001 test asserting it is unchanged). Only a
  `--models` run from the command line (`searchHeldOut`) also searches the rest of the held-out
  split, which is what 009 needs to reach the new minimums. The 001 test that asserted the
  EyeColorModel3 pipeline folder `features-eyes` now asserts `features`: that literal is wrong per
  A-9 (eye strips contain no face), not a weakened check.
- **A-29 The approval rule is on now**: `unapproved-fixture` needs no new references, and every
  fixture on main is approved through the manifest-level `approvedBy: "tombarreras"`, so it is
  enforced immediately. The test-support manifest used by the runner tests now sets an approver,
  because an "everything present and current" manifest must be approved.

Review-fix assumptions (2026-11-30, findings on iteration 1):

- **A-30 "Emulator could not start" is proven by a sentinel, and every emulator wait is bounded**:
  each android-16kb verify step writes `artifacts/ci/android-16kb-emulator-started` right after
  `getconf PAGE_SIZE` answers and before verify runs. `device-lane-outcome.ts` turns a missing summary
  into `not-run` only when that file does not exist; a verify run that started and then crashed or
  timed out fails the lane. The fallback step does not run when the first emulator started. The job
  keeps its 30-minute limit (contract); the action step gets 12 minutes with a 300 s boot timeout,
  the fallback 10 minutes (`adb wait-for-device` 120 s, boot poll 240 s), leaving about 8 minutes for
  setup, so a hung emulator still ends in the decision step. `tests/repo/ci-workflow.test.ts` pins
  the sum.
- **A-31 An empty AAR listing fails native-16kb**: the app always depends on AARs (fbjni, TFLite, ML
  Kit), and the AAR scan is CI's only arm64 coverage for prebuilt libraries (A-19, R-2), so a listing
  with no AARs fails the check. The init script also prints `FACEBREAK_AAR_FAILURE` for every AAR the
  lenient view could not resolve (components without an AAR variant, such as JARs, are skipped by a
  lenient view, not reported), and any such line fails the check.
- **A-32 still/50mp lands now; still/two-faces waits for its pipeline fixture**: the 50 MP image is
  an upscale of an approved face fixture, needs no reference (still fixtures are skipped by the golden
  runner, FR-030), so it does not depend on the recording round. `fixtures:still` now generates it
  alone when `--two-faces` is not given. It was published to tombarreras/faces-ml-models by pull
  request #1 (merged, commit f2dd9b0), and `golden/models.lock.json` source.commit moved from
  dac247f to f2dd9b0 (that commit only adds the image; model files are unchanged, and
  `assets:fetch` downloaded the image with the recorded checksum).
- **A-33 The no-face image states its purpose**: `synthetic/checkerboard` carries a `purpose` in
  fixtures/synthetic/synthetic.json (generated by `fixtures:synthetic`) naming it the FR-027 no-face
  image. It still has no machine-checked property (A-25).
- **A-34 16 KB rules apply to 64-bit ABIs only**: Android runs with 16 KB pages only on 64-bit devices;
  Google Play's 16 KB requirement and the NDK's `check_elf_alignment.sh` check only `arm64-v8a` and
  `x86_64`. The first CI run of `native-16kb` failed on the 4 KB-aligned 32-bit (`armeabi-v7a`, `x86`)
  copies inside the React Native, Hermes, fbjni and ML Kit AARs, which no 16 KB device can load. Those
  libraries stay in the report (FR-003) with verdict `not-applicable` and their alignment text, and must
  still be valid ELF; every 64-bit library is judged exactly as before, so no 16 KB-capable library
  can pass that failed before (CI stage, 2026-11-30).

## Decisions

### R-1 16 KB check: a TypeScript ELF and ZIP reader, no external tool

- **Decision**: a new check `native-16kb` reads the APK (or AAB) as a ZIP from its central directory, and
  for every `lib/<abi>/*.so` (`base/lib/<abi>/` in an AAB) it checks: (1) the ELF program headers: every
  `PT_LOAD` segment has `p_align >= 16384`; (2) storage: the entry is STORED (not deflated); (3) the
  entry's data offset in the APK is a multiple of 16384, so it can be mapped in place. Pure parsing and
  verdict logic is a new core module `packages/core/src/native/` (bytes in, report out), tested with tiny
  synthetic ELF and ZIP files built in the tests. The check runner reads the files and writes
  `artifacts/verify/native-16kb/report.json` and `report.md` listing every library, ABI, alignment,
  storage and verdict.
- **Rationale**: runs the same on Windows, Linux and macOS with nothing to install (the dev machine is
  Windows and may not install tools). Pure and unit-testable (Principle II). The rules are the ones
  Android documents for 16 KB support: segment alignment, and uncompressed, 16 KB-aligned zip entries.
- **Alternatives**: Android's `check_elf_alignment.sh` (bash, needs `objdump`/`llvm-readelf`, not on
  Windows); `zipalign -c -P 16 -v 4` from build-tools 35+ (checks zip alignment only, needs build-tools on
  PATH); `llvm-readelf` from the NDK (only where the NDK is installed). All rejected for portability; the
  report format matches what `zipalign` and `readelf` would show so a failure can be cross-checked.

### R-2 Dependency attribution and arm64 coverage for prebuilt libraries

- **Decision**: after `build-android`, the check runs a Gradle init script (committed under
  `scripts/verify/android/native-libs.init.gradle`) with task `facebreakNativeLibs`, which resolves the
  app's `releaseRuntimeClasspath` AARs and prints `group:name:version` and file path for each. The
  check opens each AAR (a ZIP), reads `jni/<abi>/*.so` for every ABI, and applies the same ELF rule
  (storage rules do not apply inside AARs). Libraries in the APK are attributed to the AAR that ships a
  library of the same name and ABI; the rest are attributed to "built from source in this project".
  npm packages that vendor `.so` files under `android/` folders in `node_modules` are attributed by path.
- **Rationale**: FR-002 asks for the dependency that ships a failing library, and A-19 needs arm64
  coverage without compiling React Native for arm64 in CI. Resolving a configuration costs seconds on the
  warm Gradle daemon that `build-android` leaves.
- **Alternatives**: scanning `~/.gradle/caches` (holds every version ever downloaded, so stale libraries
  would cause false failures); building all ABIs in CI (exceeded the 30-minute job limit in 001).

### R-3 16 KB emulator lane as its own parallel job

- **Decision**: a new CI job `android-16kb` (needs `android-build`, runs in parallel with `android`)
  installs the encrypted test APK the same way `android` does and runs verify with a new device check
  `e2e-android-16kb` on `api-level: 35`, `target: google_apis_ps16k`, `arch: x86_64`. The check first
  asserts the emulator's page size is 16384, then runs every flow tagged `16kb` (Maestro `tags:`), using
  `maestro test --include-tags 16kb`. `smoke.yaml` gets the tag; later features add the tag to their
  Android flows (002's live-camera flow first). If `ReactiveCircus/android-emulator-runner` rejects the
  target, the job installs the image with `sdkmanager` and starts the emulator in its own script.
- **Rationale**: FR-006 forbids pushing the `android` job past 30 minutes, which already holds golden and
  e2e. A parallel job adds no wall-clock time to the gate. Tags put "which flows run at 16 KB" in the
  flow file itself, so a feature adds a flow with one line.
- **Alternatives**: running the smoke flow at the end of `android` (would need a second emulator boot,
  about 3 to 5 minutes, inside the 30-minute budget); a separate flow list file (two places to edit).

### R-4 Release guard: one registry file, three passes

- **Decision**: `scripts/verify/release-guard/surfaces.json` is the registry, validated by a core module
  (`packages/core/src/release-guard/`). Each entry: `name`, `spec`, `requirement`, `markers` (unique
  strings), `modules` (paths under `src/testing/`, files or folders), `kind` (`code` or `data`), and an
  optional `native` flag for native code. The check runs three passes:
  1. **Coverage** (no build): every non-test module under `src/testing/` (generated maps included) is
     covered by exactly one entry; every entry's modules exist; every marker string appears in at least
     one of its modules' source. Failures name the module and point to the README procedure.
  2. **Test bundle**: `expo export` with `APP_VARIANT=test` for both platforms; every marker must appear
     in it (FR-010: a marker that is never present proves nothing).
  3. **Production bundle**: `expo export` with `APP_VARIANT=production`, as today; any marker found fails,
     naming the surface, its spec and requirement, and the bundle file. The fixture byte check stays.
  The report (`artifacts/verify/release-guard/report.json`) lists every surface checked and the result
  of each pass. `release-guard.ts` moves into `scripts/verify/release-guard/` beside the registry and its
  README (FR-013).
- **Markers in bundles**: a marker must be a string literal that Hermes keeps, so each test-only module
  exports or uses it at runtime (as `FakeFrameSource.kind` already does). The generated asset maps get a
  marker constant from `generate-map.ts`. The golden runner gets `FACEBREAK_GOLDEN_RUNNER`.
- **Native surfaces**: no native test-only code exists on main. For a future `native: true` entry, the
  guard also scans the release APK and iOS app when present, and reports that part `not-run` (in the
  report and as the check's reason) when they are not, never `pass`; the contract fixes this behaviour so
  the feature that adds a native surface implements it.
- **Rationale**: one file to edit per new surface (SC-009); the three passes cover FR-008 to FR-010 and the
  "marker also appears legitimately" edge case (a non-unique marker shows up in the production pass).
- **Alternatives**: a Jest repo test for coverage (would not run inside `release-guard`, so the guard's
  report would not list it); markers inferred from file names (cannot be checked in bundles).

### R-5 Face census and near-tie rule

- **Decision**: pipeline reference outputs gain `faceCount` (integer ≥ 0) and `faceAreas` (the largest
  two areas, descending, 0 to 2 integers). Writers: the native recorder (default and x86_64 sets),
  `GoldenReferenceRecorderTest.kt`, which already lists all faces before taking the largest; and this
  app's golden runner (`golden-results.json`), from which the iOS set is recorded. The ML Kit adapter
  gains `detectFaces` returning all rectangles; `detectLargestFace` uses it with the existing rule.
  Core functions: `faceCensus(rects)`, `isNearTie(areas)`, `isClearMultiFace(areas)`. Preflight:
  every pipeline output has a census (else `census-missing`, fix: re-record); an unflagged pipeline
  fixture that is a near-tie in any set fails (`near-tie`, naming fixture, set and both areas); the set
  needs at least one fixture with `faceCount >= 2` that is clear in every set (`no-multi-face`). The
  manifest flag is `pipelineExcluded: { reason }`; excluded fixtures are skipped by the runner and the
  comparator and do not count toward minimums.
- **Rationale**: puts the census where the references already are, recorded by the same procedure (no
  hand-edited values), and keeps the rule a pure core function.
- **Alternatives**: a separate census file per platform (a second thing to keep in sync with the
  references); computing census only in the RN app (the arm64 set comes from the native recorder).

### R-6 Fixture selection changes

- **Decision**: `scripts/fixtures/select.ts` gains: prefix stripping when matching originals (A-8); the
  EyeColorModel3 pipeline folder `features` (A-9); per-model pipeline counts from the A-12 table;
  `--models` to re-select only some models while keeping the rest of the manifest unchanged (so existing
  fixtures and their references stay); `--census <golden-results.json or references dir>` to skip photos
  that are near-ties or have no face, printing each skip and its reason (FR-018); and a hard failure
  listing the folders searched when a model cannot reach its minimum (US4 scenario 5). New fixture ids
  continue the model's numbering (`gender/pipeline-01..03`, `eye-color/pipeline-01..03`).
  Approval is recorded per fixture: each fixture added by 009 gets `approvedBy:
  "claude (delegated by tombarreras)"`, and fixtures without the field inherit the manifest-level
  `approvedBy` (`tombarreras`, 001's approval), which is left unchanged so 001's approval is not
  rewritten. A fixture with neither is unapproved and preflight fails on it.
- **Rationale**: keeps 001's deterministic selection and adds only what 009 needs.

### R-7 Recording the new references

- **Decision**: 001's procedure, unchanged in spirit: default set from the native app on arm64, x86_64
  pipeline set from the native app on an x86_64 4 KB emulator, iOS set from this app's CI run with
  `npm run golden:record-ios`. New: a manual workflow `.github/workflows/record-references.yml`
  (`workflow_dispatch`, input `set: x86_64 | arm64`) that checks out the public native repo at a pinned
  commit, fetches models and fixtures with `FACEBREAK_ASSETS_TOKEN`, copies the models into the native
  project's `app/src/main/ml/` (gitignored there), adds the needed ABI to the native `abiFilters` in the
  runner's working copy only, runs `npm run golden:record` on a 4 KB-page emulator, and uploads the
  reference JSON files as an artifact. The agent downloads the artifact and commits the files. The native
  repository is never modified or pushed (read-only checkout). See A-10 for the order of preference.
- **Rationale**: the dev machine cannot run a 4 KB emulator (A-10); CI can, and the native repo is
  public. The artifacts hold only scores, hashes and census numbers (A-51 of 001 allows that).
- **Alternatives**: recording x86_64 from this app's Android CI results (would be self-referencing, not
  native parity; FR-023 asks for the native app).

### R-8 Android caches: save only on main, prune superseded

- **Decision**: in `android-build`, the Gradle and ccache save steps run only when
  `github.ref == 'refs/heads/main'` (still `if: always()` for FR-033). ccache changes from one key per run
  (`ccache-<os>-<run_id>`) to one key per dependency set (`ccache-<os>-<hash(package-lock.json,
  app.config.ts)>`), saved when main has no exact hit; restore keeps the prefix fallback for both. A new
  step on main after the saves runs `node scripts/ci/prune-caches.ts`, which lists the repository's
  caches through the GitHub API and deletes, for each prefix it owns (`gradle-`, `ccache-`, `ios-`),
  every cache other than the one just saved or restored on main, plus any cache whose ref is not main
  (feature branches; FR-035 repeated idempotently). The job gets `permissions: actions: write` for that
  step's token. A test in `tests/repo/ci-workflow.test.ts` asserts that no cache save step can run
  outside main.
- **Rationale**: FR-032 to FR-035 and SC-006. The per-run ccache keys were the main source of growth;
  keying by dependency set makes main's caches a fixed set (one Gradle, one ccache, one iOS ccache, one
  CocoaPods download cache, plus setup-node's npm caches).
- **Alternatives**: keep per-run ccache keys and rely on GitHub's LRU eviction (evicts main's caches
  first when branches are busy, the problem 009 fixes); `actions/cache` with `save-always` (deprecated).
- **API budget**: one list call and a few deletes per main run, well within 5,000 requests per hour.

### R-9 iOS cache: ccache through expo-build-properties, saved from a main-only warm run

- **Decision**:
  - Remove the `Pods cache` step (it restores `ios/Pods`, which `expo prebuild --clean` deletes).
  - Enable React Native's iOS compiler cache for the test variant when `FACEBREAK_IOS_CCACHE=1` (set
    only in CI): `expo-build-properties` `ios.ccacheEnabled: true`, which makes the generated Podfile
    route C, C++ and Objective-C compiles through ccache. Install ccache with Homebrew in the job.
    `CCACHE_DIR` is in `$RUNNER_TEMP` (outside `ios/`, so prebuild cannot delete it), with
    `CCACHE_BASEDIR` = workspace, `CCACHE_COMPILERCHECK=content`, `CCACHE_SLOPPINESS` including
    `clang_index_store,file_stat_matches,include_file_ctime,include_file_mtime,ivfsoverlay,pch_defines,modules,system_headers,time_macros`,
    `CCACHE_MAXSIZE=2G`.
  - Cache the CocoaPods download cache (`~/Library/Caches/CocoaPods`), also outside `ios/`.
  - Key: `ios-ccache-<xcode version>-<arch>-<hash(package-lock.json, app.config.ts)>`, exact match only
    (no restore-key fallback), so a toolchain, architecture or dependency change misses cleanly (FR-038).
    The Xcode version comes from `xcodebuild -version` after "Select Xcode 26"; the arch is the first
    simulator arch `build-ios` will build (x86_64 while ML Kit pods are installed).
  - A failed restore is a cache miss, not a failure (actions/cache behaviour); a corrupt ccache is
    detected by ccache itself and recompiled, so FR-038's fallback to a cold build holds.
  - Log: `ccache --zero-stats` before and `ccache --show-stats --verbose` after the build, and a line in
    the step summary with hits, misses and hit rate (FR-040).
  - Saving: the iOS job also runs on `push` to main in a `warm` mode: it computes the key, checks with
    `actions/cache/restore` `lookup-only: true`, and if main already has it, stops (about a minute of
    runner time). On a miss it runs `build-ios` only (no golden, no e2e) and saves. Pull request runs
    restore and never save (FR-039). The gate already allows `ios` to be skipped or green on push.
- **Rationale**: React Native core and Expo modules are already precompiled xcframeworks in SDK 58
  (`buildReactNativeFromSource` false, `usePrecompiledModules` true), so the remaining compile is
  third-party pods (Nitro and VisionCamera C++, fast-tflite C++, screens, safe-area), most of which is
  C++/Objective-C that ccache covers. Without a main run, nothing could save a cache PRs can restore,
  because GitHub scopes PR caches to the PR.
- **Plan B (if SC-007 is not met after 10 runs)**: cache Xcode's DerivedData (outside `ios/`) under the
  same key, and run prebuild without `--clean` in CI (a fresh checkout has no `ios/` to clean), with
  Pods restored to unchanged mtimes so Xcode's incremental build reuses outputs. Chosen only if measured
  ccache hit rates are high and the job is still over 30 minutes; recorded here with the numbers.
- **Alternatives**: keeping a Pods cache restored after prebuild (saves only download time, not compile
  time); a DerivedData cache first (fragile across mtime changes from checkout and prebuild).

### R-10 Gate extensibility: one check definition

- **Decision**: `packages/core/src/verify/check-ids.ts` becomes the single list of check definitions,
  each with `id`, `modes`, `macOnly`, `dependsOn`, `device`, `platform` and a new `ciJob`
  (`static | android-build | android | android-16kb | ios`). `CHECK_IDS` is derived from it. The verify
  CLI gains `--job <ciJob>`, and each CI job runs `npm run verify -- --job <name>` instead of a
  hand-written `--only` list. `scripts/verify/checks/index.ts` keeps the runner map; a unit test fails
  when a definition has no runner or a runner has no definition. The procedure is documented in
  `scripts/verify/README.md`.
- **Rationale**: FR-031 and SC-009: adding a check means one definition plus its runner function, and it
  then appears in the summary, in the right mode and in the CI job, with nothing else to edit.
- **Alternatives**: keep `--only` lists in ci.yml (three places to edit, easy to forget one).

### R-11 Still-image fixtures and their property checks

- **Decision**: synthetic ones are generated by `npm run fixtures:synthetic` into
  `fixtures/synthetic/still/` (committed): `no-face.png` (the existing checkerboard is reused by
  reference rather than duplicated), `exif-1.jpg` … `exif-8.jpg`, `transparent.png` (RGBA with a
  transparent region), `corrupt.jpg` (a JPEG start marker followed by deterministic garbage). Private
  ones are generated by a new `npm run fixtures:still` from approved private fixtures: `still/two-faces`
  (the A-15 photo at its original resolution, capped at 4096 px) and `still/50mp.jpg` (an approved face
  fixture upscaled with sharp's lanczos3 to 8700x5800 = 50.46 MP, JPEG quality 90). Each entry declares
  its `property` (`orientation: n`, `minPixels: 50000000`, `alpha: true`, `undecodable: true`,
  `faces: 2`, `faces: 0`). `golden-preflight` measures the property with sharp (scripts side) and fails
  naming the fixture and what it found. `faces` is checked against the census, not by sharp.
- **Rationale**: FR-027 to FR-030; the generator already exists for synthetic fixtures; sharp is
  already a pinned devDependency (0.35.5).

### R-12 Dependencies

No new npm dependency. Used as already pinned in package.json: sharp 0.35.5 (fixtures, still-image
properties), yaml 2.9.1 (reading flow tags in tests), Node 24 built-ins (in the APK a DEFLATED
library is itself a failure, so only its ELF header is inflated for the report; libraries inside AARs
are usually deflated and are inflated with `node:zlib` `inflateRawSync` in the check runner, while the
core parser stays bytes-in, report-out). New CI pieces: Homebrew `ccache` on macOS
(latest from the runner's Homebrew, version printed in the log), the API 35 `google_apis_ps16k` x86_64
system image, and an API 35 arm64-v8a `google_apis` image on `ubuntu-24.04-arm` for the manual recording
workflow only. Third-party actions stay pinned by commit SHA; `actions/cache/restore` and
`actions/cache/save` stay at v6.1.0.

## Delegated reviews

- **still/50mp (2026-11-30)**: reviewed the source fixture `character-flaws/pipeline-01` (dataset
  folder and file as recorded in the manifest, licence field `bing-license-filter-unverified`, already
  approved by tombarreras in 001) and a 600 px preview of the generated 8700x5800 JPEG. Checked: one
  clear adult face, no watermark, nothing offensive, the 3:2 source fits the 3:2 target so cover
  cropping removes nothing material, 50,460,000 pixels (>= 50,000,000), JPEG decodes, file 2.2 MB,
  written only under the gitignored fixtures/private/. Why chosen: a 3:2 landscape adult portrait
  (the 3:2 photos age/pipeline-02 and ancestry/pipeline-02 were passed over: a child with a stock
  watermark, and a close crop). Decision: approved, manifest `approvedBy: "claude (delegated by
  tombarreras)"`; published to faces-ml-models by pull request #1, merged.

Fixture selection approvals (FR-022) are recorded here when fixtures are chosen,
one entry per photo: fixture id, dataset folder and file, licence field, why chosen, what was checked
(a single clear face or a clear largest face; face detected on every platform per the census; no
near-tie; licence field noted; nothing offensive in the labels it would receive) and the decision.

### Pipeline fixtures for GenderModel2, HairStyleModel4 and EyeColorModel3 (010 T010 to T018, 2026-12-01)

Selected with `npm run fixtures:select -- --dataset E:\mldata --models
GenderModel2,HairStyleModel4,EyeColorModel3 --exclude <rejects> --include <two-face photo>` (the
`--exclude` and `--include` options were added in 010 for this round). Every candidate is the
uncropped original of an image in the model's held-out test split (FR-020; A-8, A-9). The agent viewed
the candidates in the selector's order as numbered contact sheets (the first 27 per model, plus about
640 gender, 216 hair and 162 eye originals searched for a two-face photo), then each chosen fixture at
its stored 512-pixel size. The licence field of every photo is `bing-license-filter-unverified`, the
dataset's only value, recorded in the manifest. The census of the recording round is the final face
check (A-16); until then "face detected on every platform" is pending.

Rejected in review (never picked; listed in the `--exclude` file kept outside the repository):
- gender, candidates 1 to 10 in selector order: stock watermarks with image IDs (shutterstock,
  getty, iStock, depositphotos), a TV channel logo over a film still, a URL overlay on a lingerie photo,
  a CGI render, a small full-body face, children, and partial nudity.
- features-hair, candidates 1 to 5 and 8 to 16: a child, a probable TV still, recognisable public
  figures (four), a selfie of a possible minor, a private social-media selfie, a social-media handle
  overlay, a face turned down under
  a head covering, a revealing outfit, an iStock watermark over a minor, an alamy watermark over a child,
  and a probable TV presenter (Mullet).
- features (eye colour), candidates 1, 2, 4 and 6: children (one with a getty watermark, one with a
  dreamstime watermark, one with visible skin injuries) and a face cropped at every edge under a
  heavy colour filter.

Approved (each: one clear adult face, no watermark, logo or handle overlay, not a recognised public
figure, nothing offensive in the labels it would receive; manifest `approvedBy: "claude (delegated
by tombarreras)"`):
- **gender/pipeline-01**: `gender/Female/6fa4d934-ece6-4f97-bdd2-93c7efddac4f.jpg`, 512x352. Studio
  head-and-shoulders portrait of a woman on white. Approved.
- **gender/pipeline-02**: `gender/Male/1a0e711b-507e-4be6-9390-00e8070cca95.jpg`, 512x512. Man
  outdoors, face in three-quarter view, open shirt (no nudity beyond the chest). Approved.
- **gender/pipeline-03**: `gender/Female/17463e67-3544-4151-8b21-dee86d774ca2.jpg`, 377x512. Older
  woman, frontal, smiling, studio background. Approved.
- **hair-style/pipeline-01**: `features-hair/Buzz Cut/db988778-b058-46dd-bf7b-7c534aee8a62.jpg`,
  410x512. Woman with a shaved head, frontal. Approved.
- **hair-style/pipeline-02**: `features-hair/Curly/a5c17316-dea8-4b3b-9bb5-9f6b834a6707.jpg`,
  512x269. Woman with curly hair holding a hair dryer, frontal face. Approved.
- **hair-style/pipeline-03**: `features-hair/Women's Short/56819c9b-d17f-41de-bbc2-c9d7be245cd4.jpg`,
  512x341. Older woman with short grey hair, studio background. Approved.
- **eye-color/pipeline-01**: `features/Blue Eyes/d1de1b49-7b71-48fa-b7a7-4c7430f89786.jpg`, 512x288.
  Close portrait of a woman, frontal. Approved.
- **eye-color/pipeline-02**: `features/Grey Eyes/0cd0e5f5-7db0-4f96-b24a-4cb732195906.jpg`, 512x288.
  Woman with glasses, hands raised beside the face, frontal. Approved.
- **eye-color/pipeline-03**: `features/Grey Eyes/2a320852-67f9-44ef-a490-d9edd02670ce.jpg`, 200x300
  (the original is small). Head-and-shoulders portrait of a man. Approved.
- **eye-color/pipeline-04** (the two-face fixture, A-15, 010 R-6):
  `features/Closed Eyes/4fb293ce-93fd-4720-b7bd-545cbc4ca4b1.jpg`, 512x288. A make-up collage of one
  woman: a large frontal face with closed eyes (about 3 times the area of the second), a smaller
  three-quarter face in the lower right, and an eye close-up (no full face). Why chosen: across the
  searched originals of the three models no natural photo had two frontal faces with the second
  clearly smaller; candidates passed over were a second face turned away (gender, Female/aa7ac6ce),
  three similar-sized faces cut at the edges (Female/86d3eb4f), and profile second faces
  (Male/56eaaab9, Female/34d907a6, Male/71e9cbe4). Male/56eaaab9 (frontal man, woman in profile) is
  the fallback if the census does not find two clear faces here. Approved, pending the census
  (`faces: 2` and largest >= 1.2 x second on all three sets).
- **still/two-faces**: the same original at 1280x720 (under the 4096-pixel cap), JPEG, written by
  `npm run fixtures:still` with `sharesFileWith: eye-color/pipeline-04` and `property: { faces: 2 }`;
  `still/50mp` regenerated byte-identical (sha256 `90b0a707…`). Approved, pending the same census.

Existing pipeline fixtures: the selector added GenderModel2 and HairStyleModel4 to all 29 existing
pipeline fixtures (009 FR-024); their images and approvals are unchanged.

Published to `tombarreras/faces-ml-models` by pull request #2 (branch
`facebreak-rn-010-pipeline-fixtures`), merged as `5b6aec4924ce6a0e59d7edb711cc5f395b55aa02`, which is
now `source.commit` in `golden/models.lock.json`; all 111 manifest images in that commit match their
checksums. `eye-color/pipeline-01..03.png` replaced the eye strips 001 dropped under the same names;
earlier commits keep the old files.

## Planted failures

Each plant was made in the working copy, run, and reverted; none was committed (SC-001).

| Area | Plant | Result | Date |
|------|-------|--------|------|
| Gate (§1) | Definition `demo` added to `CHECKS` with no runner | `scripts/verify/checks/index.test.ts` failed with `demo has no runner` | 2026-11-30 |
| Release guard (§2) | `stubFor` in a scratch copy of `metro.config.js` returns null for `fake-frame-source.ts` (and the `src/testing/` modules it imports, which otherwise stop the production export for lack of a stub) | `fail`: `surface fake-frame-source (001-test-ci-foundation FR-006): marker FACEBREAK_FAKE_FRAME_SOURCE found in production bundle artifacts/release-guard/export/_expo/static/js/android/entry-….hbc (+103 more)`; the log also named `test-asset-maps` LEAKED and the fixture files found | 2026-11-30 |
| Release guard (§2) | Same for `golden-runner.ts` (and its imports) | `fail`: `surface golden-runner (001-test-ci-foundation FR-010): marker FACEBREAK_GOLDEN_RUNNER found in production bundle …` | 2026-11-30 |
| Release guard (§2) | Same for the generated maps (`test-asset-maps`): they leak with either module above | `surface test-asset-maps (001-test-ci-foundation FR-006): marker FACEBREAK_TEST_ASSET_MAP found in production bundle …` in both runs | 2026-11-30 |
| Release guard (§2) | `src/testing/new-fake.ts` with no registry entry | `fail` in 0 s (pass 1, before any export): `src/testing/new-fake.ts is not registered: add it to an entry in scripts/verify/release-guard/surfaces.json (see README.md)` | 2026-11-30 |
| Release guard (§2) | `golden-runner` entry lists `old-runner.ts`, which does not exist | `fail`: `surface golden-runner lists src/testing/old-runner.ts, which does not exist: remove it from the registry` | 2026-11-30 |
| Release guard (§2) | Marker `FACEBREAK_NEVER_USED` added to `golden-runner` | `fail`: `surface golden-runner: marker FACEBREAK_NEVER_USED is not in any of its modules` | 2026-11-30 |
| Still images (§5) | `fixtures/synthetic/still/transparent.png` replaced by an opaque PNG, checksum updated in `synthetic.json` | `golden-preflight` `fail`: `still/transparent: expected alpha, found no alpha channel` | 2026-11-30 |
| 16 KB (§3, unit level) | Synthetic `.so` with `p_align` 4096; the same library DEFLATED in an APK; an APK with no `lib/` (built in `packages/core/src/native/*.test.ts` and `scripts/verify/checks/native-16kb.test.ts`) | `segment alignment 4096 < 16384`, `stored compressed in <package>; cannot be loaded in place`, `no native libraries found in <package>`, each asserted by a unit test. The repeat on a copy of the real APK (T040) needs the CI-built APK | 2026-11-30 |
| Census (§5, unit level) | Areas `[1000, 970]` and `[1000, 800]`; a pipeline output without `faceCount`; manifest approver null | `near-tie` naming fixture, set and both areas; `[1000, 800]` passes; `census-missing` naming file and fixture; `<fixture> has no approver` (unit tests in `packages/core/src/golden/preflight.test.ts`). The repeat on committed references waits for the recording round (A-26) | 2026-11-30 |
| Census (010 T033, committed references) | `faceAreas` of emotions/pipeline-01 in the x86_64 EmotionsModel1600 set set to `[1000, 970]` | `fail`: `emotions/pipeline-01 is a near-tie on x86_64: faces 1000 and 970 px² are within 5%; exclude it or select another photo` | 2026-12-16 |
| Census (010 T033) | Same with `[1000, 800]` | `golden-preflight` `pass` | 2026-12-16 |
| Census (010 T033) | `gender/pipeline-01` removed from the manifest | `fail` with `unknown-fixture`: `golden/references/pipeline/GenderModel2.json refers to gender/pipeline-01, which is not in the fixture manifest (+5 more)`. Not the minimum text: since 009 FR-024 all 39 active pipeline fixtures cover GenderModel2, so one removal leaves 38 | 2026-12-16 |
| Census (010 T033) | GenderModel2 left in the `models` of only 2 pipeline fixtures (to reach the minimum) | `fail`: `GenderModel2 has 2 pipeline-level fixtures; at least 3 are required: run npm run fixtures:select -- --models GenderModel2` | 2026-12-16 |
| Census (010 T033) | `faceCount` removed from emotions/pipeline-02 in the x86_64 EmotionsModel1600 set | `fail` with `census-missing`: `golden/references/x86_64/pipeline/EmotionsModel1600.json has no face census for emotions/pipeline-02 (no face census); re-record (README, Golden tests)` | 2026-12-16 |
| Census (010 T033) | `approvedBy` removed from age/pipeline-04 and the manifest-level approver nulled | `fail` with `unapproved-fixture`: 99 findings including `age/pipeline-04 has no approver`; with the manifest-level approver nulled alone, 98 (the pre-010 fixtures that rely on it) and age/pipeline-04 is not among them | 2026-12-16 |
| 16 KB (010 T046, real APK) | `p_align` 4096 in libNitroImage.so of a copy of the CI-built app-test.apk | `fail`: `libNitroImage.so (x86_64, built from source): segment alignment 4096 < 16384` (run 49825393435) | 2026-12-16 |
| 16 KB (010 T046) | The same library re-zipped DEFLATED in a copy | `fail`: `libNitroImage.so (x86_64, built from source): stored compressed in …/planted-2.apk; cannot be loaded in place` (run 49825393435) | 2026-12-16 |
| 16 KB (010 T046) | A copy with no `lib/` | `fail`: `no native libraries found in …/planted-3.apk` (run 49825393435) | 2026-12-16 |

## CI validation (2026-12-01, PR #6)

Run 46656939216, head 86f6cbf, full gate green:

- **T038:** `native-16kb` passed on the CI-built APK in 4 s. 32-bit ABIs are reported as not applicable (A-34).
- **T039:** in `android-16kb`, `getconf PAGE_SIZE` returned 16384, and `e2e-android-16kb` passed the smoke flow in 38 s.
- **T093:** job times and limits:

  | Job | Time | Limit |
  |---|---|---|
  | `static` | 1 min 38 s | 15 min |
  | `android-build` | 7 min 30 s | 30 min |
  | `android` | 5 min 43 s | 30 min |
  | `android-16kb` | 4 min 36 s | 30 min |
  | `ios` (cold) | 44 min 6 s | 45 min |

  The whole gate took 44 min 53 s, just under the 45-minute limit.
- **iOS margin:** the iOS job ran cold every time on this PR, because the iOS ccache saves only from main. It got past the slow macOS runners only after these 001 amendments: the 6-minute iOS flow ceiling (FR-016), the 10-minute iOS boot limit (A-20) and the adb install retry. 010 measures the warm times (SC-007) after this merges.

## Cache cleanup (010 T040, 2026-12-01)

Checked once after main's first post-merge run 46678829077 (push of 1dfa5e8, completed 2026-12-01
15:53 UTC, all jobs green), which saved the warm caches and ran the first prune (A-24, 010 A-14).

- **Before** (010 A-14 snapshot at plan time, before the first prune): 20 caches, including 9 per-run
  `ccache-Linux-<run id>` keys (about 186 MiB each), 3 `gradle-Linux-…` (2.02 GiB each) and 2
  `pods-macOS-…` (425 MiB each), most of them from feature branches.
- **Deleted by the prune step** of run 46678829077: every Gradle, ccache and iOS cache not on
  `refs/heads/main` and every superseded key: all the snapshot's per-run ccache keys, feature-branch
  Gradle caches and old `pods-macOS-…` keys are gone (the exact list is not in the run log; the count
  fell from 20 to 9 although the run itself saved five new main caches).
- **After the prune**: 9 caches, 3.55 GiB: on main `gradle-Linux-cfb3d30d…` (2,377 MiB),
  `ccache-Linux-cfb3d30d…` (186 MiB), `ios-pods-26.6-cfb3d30d…` (266 MiB),
  `ios-ccache-26.6-x86_64-cfb3d30d…` (0 MiB) and two setup-node npm caches (170 and 160 MiB); on
  `refs/pull/3`, `/5` and `/6` one setup-node npm cache each (160 MiB), which A-14 excepts.
- **Deleted by hand**: no feature-branch cache was left to delete. One main cache was deleted:
  `ios-ccache-26.6-x86_64-cfb3d30d…` (id 11390737151, 0 MiB). The warm build of run 46678829077
  compiled 668 files through React Native's `ccache-clang.sh` wrapper, yet ccache counted 0 calls in
  `$CCACHE_DIR` (`iOS ccache: 0 hits, 0 misses`): Xcode starts the compiler without the job's
  `CCACHE_*` variables, so the saved cache was empty. Kept, it would have been an exact hit for every
  later main run (same key), so main would never have saved a real one. 010 writes the settings into
  ccache's system config instead (010 research A-21); the next main push saves a real cache.
- **Total after**: 8 caches, 3.55 GiB. SC-006 (all caches ≤ 8 GB, due on or after 2026-12-08) is
  measured in 010 T071.

## New fixtures in CI (010 T034, 2026-12-15, PR #7)

Dispatched run 49587178640, head ec5a0cb, every gate job green (iOS 38 min 41 s):

- `golden-android` (x86_64 set) and `golden-ios` each pass 181 of 181 checks. Each report lists 39
  pipeline checks for GenderModel2, 39 for HairStyleModel4 and 4 for EyeColorModel3 (at least 3 each,
  SC-002). Android passes one close call under the amended 001 FR-010 (HairStyleModel4 on
  gender/pipeline-02; 010 research A-35).
- `golden-preflight` passes with the census rules on, which includes `still/two-faces` meeting
  `faces: 2` (it reports a still fixture only when its property is not met).
- The first run on the census commit (48303084409, b9ff39c) failed `golden-android` on that close call;
  010 A-35 records the cause, the decision and the reruns that followed.

## iOS flow timings (010 US4)

**Baseline (010 T055)**: dispatched run 49587178640, head ec5a0cb, warm iOS job 38 min 41 s. Phases are
computed from the artifacts' `commands.json` with `flowPhases` (010 A-36: the run itself omitted them).
Seconds; one attempt per flow, all passed.

| Platform | Flow | Attempt | Status | Total | Driver start | launchApp | Cold start | Rest |
|---|---|---|---|---|---|---|---|---|
| ios | fake-sequence | 1 | pass | 130.5 | 61.5 | 15.9 | 35.7 | 17.4 |
| ios | missing-fixture | 1 | pass | 102.0 | 38.4 | 14.9 | 1.0 | 47.7 |
| ios | smoke | 1 | pass | 102.0 | 34.1 | 14.8 | 31.0 | 22.3 |
| android | fake-sequence | 1 | pass | 17.1 | 9.3 | 1.4 | 2.9 | 3.6 |
| android | missing-fixture | 1 | pass | 15.1 | 7.8 | 1.6 | 0.7 | 5.0 |
| android | smoke | 1 | pass | 23.0 | 8.6 | 1.7 | 2.6 | 10.1 |

Every iOS attempt was already under 3 minutes in this run; driver start-up (34 to 62 s) and the first
cold start (31 to 36 s) are the largest phases. missing-fixture's first wait is not `main-screen`, so its
"cold start" is the first wait of that flow and its launch cost lands in "rest".

**Reductions tried (010 T056, T057)**, pushed together for one comparison run (T058):
- a. `--no-reinstall-driver` on iOS for every flow after the first (scripts/verify/checks/e2e-device.ts).
- b. The iOS E2E driver's `prepare` launches and terminates the app once after install
  (`IosSimulator.warmUp`).

**After a and b (010 T058)**: dispatched run 49858430327, head 333860e, iOS job 26.8 minutes (build 11,
golden-ios 7, e2e-ios 5.4; a faster runner than the baseline's). Seconds:

| Flow | Baseline total | a+b total | Driver start | launchApp | Cold start | Rest |
|---|---|---|---|---|---|---|
| fake-sequence | 130.5 | 126.2 | 38.9 (was 61.5) | 48.7 (was 15.9) | 26.0 | 12.6 |
| missing-fixture | 102.0 | 85.3 | 35.3 (was 38.4) | 12.4 | 0.9 | 36.8 |
| smoke | 102.0 | 86.4 | 23.1 (was 34.1) | 12.9 | 29.7 | 20.6 |

Total e2e flow time fell from 334.5 s to 297.9 s (11%). Runner speed varies widely between runs (golden-ios
took 7 minutes here and 12 to 16 before), so the gain is not attributable to one option; neither made a
flow slower, so both are kept (T058). The run before it (49846968715) timed out with e2e-ios still running
after 9 minutes but left no artifact (010 A-41), so its cause is unknown.

**Decisions (010 T059 to T061)**: option c is skipped: every iOS attempt was already under 3 minutes in
both measured runs, the condition for trying it. Option d is skipped: `coldStartMs` was at most 30 s (26.0
and 29.7 s; the baseline's 35.7 s became 26.0 s). The reductions are final: R-5 options a and b.

## Counted runs (010 T062, T063)

The window starts 2026-12-16 when PR #7 is marked ready; code final at 7cfaa3b (010 A-43).

| # | Run | Date | Head | Event | Counted | Note |
|---|---|---|---|---|---|---|
| 1 | 49873503840 | 2026-12-16 | 7cfaa3b | pull_request | yes | ready_for_review run. Android green; iOS no macOS runner |
| 2 | 49877615532 | 2026-12-16 | b0a6981 | pull_request | yes | all green; iOS 36.4 min |
| 3 | 49885561106 | 2026-12-16 | d180d6f | pull_request | yes | android-16kb: launcher ANR dialog over the app (fixed, 010 A-44); iOS 40.2 min |
| 4 | 49894713459 | 2026-12-16 | 2b97ef5 | pull_request | yes | iOS timeout (build 27 min); GitHub marks the run cancelled, the gate ran (010 A-45) |
| 5 | 49906612117 | 2026-12-16 | 6bc59dc | pull_request | yes | Android green; iOS no macOS runner |
| 6 | 49910562128 | 2026-12-16 | efa3e74 | pull_request | yes | golden-android read a half-written results file (fixed, 010 A-46); iOS timeout |
| 7 | 49919784112 | 2026-12-16 | 7b7f3a2 | pull_request | yes | Android green; iOS no macOS runner |
| 8 | 49923482527 | 2026-12-16 | af3f296 | pull_request | yes | Android green; iOS timeout (build 20, golden 15, e2e cut off) |
| 9 | 49932875529 | 2026-12-16 | dc698c9 | pull_request | yes | Android green; iOS simulator hang: `launch` and `install` timed out (27 min) |
| 10 | 49937538983 | 2026-12-17 | 5c5b599 | pull_request | yes | Android green; iOS simulator hang again (36.2 min) |

## Counted-run metrics (010 T064 to T073, 2026-12-17)

From `node scripts/ci/run-metrics.ts` over the 10 runs above. Runs 1 to 8 had their restore steps labelled
`UNKNOWN STEP` by `gh run view --log`; the restores were read from the key lines (010 A-47).

### SC-005 (Android caches)

| Run | Date | Gradle restore | ccache restore | Saves skipped | android-build minutes | SC-005 |
|-----|------|----------------|----------------|---------------|-----------------------|--------|
| 49873503840 | 2026-12-16 | exact | exact | yes | 9 | yes |
| 49877615532 | 2026-12-16 | exact | exact | yes | 9 | yes |
| 49885561106 | 2026-12-16 | exact | exact | yes | 8.5 | yes |
| 49894713459 | 2026-12-16 | exact | exact | yes | 8.9 | yes |
| 49906612117 | 2026-12-16 | exact | exact | yes | 9 | yes |
| 49910562128 | 2026-12-16 | exact | exact | yes | 8.3 | yes |
| 49919784112 | 2026-12-16 | exact | exact | yes | 8.7 | yes |
| 49923482527 | 2026-12-16 | exact | exact | yes | 8.1 | yes |
| 49932875529 | 2026-12-16 | exact | exact | yes | 7.8 | yes |
| 49937538983 | 2026-12-17 | exact | exact | yes | 7.9 | yes |

SC-005: 10 of 10 counted runs restored both caches from main with no save step: met

### SC-007 (iOS job)

| Run | Date | iOS minutes | ccache hit rate | Under 30 | Outcome |
|-----|------|-------------|-----------------|----------|---------|
| 49873503840 | 2026-12-16 | 15 | n/a | yes | no-runner |
| 49877615532 | 2026-12-16 | 36.4 | 0% | no | finished |
| 49885561106 | 2026-12-16 | 40.2 | 0% | no | finished |
| 49894713459 | 2026-12-16 | 46.1 | n/a | no | timeout |
| 49906612117 | 2026-12-16 | 15 | n/a | yes | no-runner |
| 49910562128 | 2026-12-16 | 45.5 | 0% | no | timeout |
| 49919784112 | 2026-12-16 | 15 | n/a | yes | no-runner |
| 49923482527 | 2026-12-16 | 47.2 | n/a | no | timeout |
| 49932875529 | 2026-12-16 | 27 | 0% | yes | finished |
| 49937538983 | 2026-12-17 | 36.2 | 0% | no | finished |

SC-007: 4 of 7 iOS jobs within the 45-minute limit (3 without a macOS runner, not counted): not met

### US4 (iOS flow attempts)

| Run | Flow | Attempt | Seconds | Phases |
|-----|------|---------|---------|--------|
| 49873503840 | unreadable | | | |
| 49877615532 | fake-sequence | 1 | 231 | driver 113 s, launch 33 s, cold start 56 s, rest 29 s |
| 49877615532 | missing-fixture | 1 | 156 | driver 74 s, launch 28 s, cold start 1 s, rest 53 s |
| 49877615532 | smoke | 1 | 167 | driver 56 s, launch 55 s, cold start 34 s, rest 22 s |
| 49885561106 | fake-sequence | 1 | 205 | driver 70 s, launch 53 s, cold start 38 s, rest 44 s |
| 49885561106 | missing-fixture | 1 | 108 | driver 40 s, launch 16 s, cold start 1 s, rest 52 s |
| 49885561106 | smoke | 1 | 202 | driver 75 s, launch 21 s, cold start 45 s, rest 62 s |
| 49894713459 | unreadable | | | |
| 49906612117 | unreadable | | | |
| 49910562128 | fake-sequence | 1 | 183 | driver 68 s, launch 56 s, cold start 39 s, rest 19 s |
| 49910562128 | missing-fixture | 1 | 138 | driver 65 s, launch 14 s, cold start 2 s, rest 57 s |
| 49910562128 | smoke | 1 | 162 | driver 49 s, launch 20 s, cold start 36 s, rest 57 s |
| 49919784112 | unreadable | | | |
| 49923482527 | unreadable | | | |
| 49932875529 | unreadable | | | |
| 49937538983 | unreadable | | | |

US4 over 3 counted runs: every attempt under 3 minutes: no

The US4 table has three readable runs: the other seven iOS jobs had no runner, timed out (their
artifact zip predates A-41 or was cut off) or hung before e2e-ios.

**Verdicts**
- **SC-005 (T065): met.** All 10 android-build jobs restored Gradle and ccache with an exact hit on
  main's keys and skipped every save step; android-build took 7.8 to 9 minutes.
- **SC-006 (T071): met.** `gh cache list` on 2026-12-17: 5 caches, 3.08 GiB, all on refs/heads/main
  (Gradle 2,377 MiB, ccache 186, ios-pods 266, two setup-node npm caches 170 and 160).
- **SC-007 (T067, amended 2026-12-16): not met.** 4 of the 7 iOS jobs that got a runner finished within
  45 minutes (57%, the bar is 80%); 3 timed out and 3 had no runner. Causes: slow macOS runners (builds of
  15 to 27 minutes, golden-ios 7 to 16), and twice the simulator stopped answering `simctl launch` and
  `install` (runs 9 and 10, also seen in 48303090244). Per the amendment there is no plan B and no second
  set; the iOS cache does not help yet: ccache counted 0 hits in every run (T073), and main holds no
  iOS ccache key, only ios-pods.
- **FR-007 ceiling (T068): stays 6 minutes on iOS.** Attempts reached 231 s (runs 2, 3 and 6), above 3
  minutes; `IOS_FLOW_TIMEOUT_MS` is unchanged. T070 does not apply.

## iOS cache comparison (010 T066, T074, 2026-12-17)

Run 49945808652 (`workflow_dispatch`, `ios_cache=skip`) and run 49945817601 (the pull request run,
caches restored) both ran commit eb39adf.

| Run | Caches | build-ios | golden-ios | e2e-ios |
|-----|--------|-----------|------------|---------|
| 49945808652 | skipped | 24m 29s | 181 of 181 pass (70 model, 111 pipeline) | cancelled at the 45-minute limit |
| 49945817601 | restored | 22m 2s | 181 of 181 pass (70 model, 111 pipeline) | cancelled at the 45-minute limit |

- **golden-ios: identical.** artifacts/golden/ios/report.json and results.json match exactly with
  the start and finish times left out. The cache does not change any model output.
- **e2e-ios: not compared.** Both jobs hit the 45-minute limit during e2e-ios, so neither has e2e
  results. Under the gate amendment (001 FR-020, 2026-12-17; 010 A-48) a timeout only warns, and no
  extra counted run is spent on this. The restored cache saved about 2.5 minutes of build time;
  ccache still counted no hits (see SC-007 above).

## CI validation (010 T082, 2026-12-17, PR #7)

The quickstart walk on the 010 branch. Each line gives the section, the runs that show it and the outcome.

| Section | Runs | Outcome |
|---------|------|---------|
| 009 §3, 16 KB check | every counted run's `android-build`; plants run 49825393435 | `native-16kb` passed on the CI-built APK each time. All three plants on a copy of the real APK failed with the expected text (see "Planted failures"). |
| 009 §4, 16 KB emulator lane | 12 runs: the 10 counted runs, 49945808652 and 49945817601 | 11 of 12 passed. Run 49885561106 failed on a launcher ANR dialog over the app, fixed by `hide_error_dialogs` (010 A-44); every run after the fix passed. The A-42 RAM change came before the window. SC-002 counts runs on main after the merge, so it is measured there; main has 6 push runs so far. |
| 009 §6 and 010 §5, Android caches | the 10 counted runs; `gh cache list` | SC-005 met: 10 of 10 exact hits and no save. SC-006 met: 5 caches, 3.08 GiB, all on refs/heads/main, checked again on 2026-12-17. The cleanup is recorded in "Cache cleanup". |
| 009 §7 and 010 §6, iOS cache | the 10 counted runs; 49945808652 against 49945817601 | SC-007 (amended) not met: 4 of 7 jobs that got a runner finished in time. ccache got 0 hits. golden-ios is identical with and without the cache (see "iOS cache comparison"). Under 001 FR-020 (amended 2026-12-17), an iOS timeout now warns instead of failing the gate. |
| 010 §1, local checks | each commit | `npm run verify:fast` passes, except `secrets`, which is `not-run` locally because gitleaks is not installed. |
| 010 §2, census | census commit a7d072a | `CENSUS_RULES_ENABLED = true`. Preflight passes. The plants are in "Planted failures" (010 T033). |
| 010 §3, new fixtures in CI | see "New fixtures in CI" | golden-android and golden-ios pass with the new pipeline fixtures; Android has one close call (001 FR-010, amended 2026-12-15). `git ls-files` lists no fixture image: the 15 tracked images are app assets and synthetic stills. |
| 010 §4, 16 KB plants | 49825393435 | All three plants failed as expected. |
| 010 §7, iOS flow timings | the 10 counted runs | The longest attempt took 231 s, so `IOS_FLOW_TIMEOUT_MS` stays at 6 minutes (001 FR-016 note). |
| 010 §8, documentation | this branch | 001 has dated notes on FR-007, FR-010, FR-016, FR-020 and SC-003. Each moved 009 task points to its outcome. |

Planted failures: every plant in 009 SC-001 that this branch ran is in "Planted failures", and none was missed.
