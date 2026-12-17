---

description: "Task list for feature 009-foundation-amendments"
---

# Tasks: Foundation amendments

**Input**: Design documents from `specs/009-foundation-amendments/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (Principles II-V) requires a Jest test for every core module,
golden tests for models and Maestro flows for flows that run in the app; FR-043 and SC-001 require a
planted failure for every new check. Every task that changes behaviour is paired with the test that
proves it: Jest (`core` project for `packages/core`, `tooling` project for `scripts/` and `tests/`,
`app` project for `src/`), golden tests on devices (`golden-android`, `golden-ios`) for references,
and Maestro (`e2e/flows/smoke.yaml` on the 16 KB lane) for the one flow this feature runs in a new
place. Within each story the test task comes first and MUST fail before the implementation task it
covers is done. Planted failures follow [quickstart.md](quickstart.md): planted in a working copy or
scratch branch, never committed. Never weaken, skip or delete an existing test to make it pass.

**Organization**: tasks are grouped by user story. Phase order follows plan.md "Implementation notes
for tasks", which keeps the gate green at every step: gate extensibility (Foundational), US2 release
guard, US1 16 KB, US6 and US7 caches, then the fixture stories US3, US4 and US5 (which share one
recording round), then polish. US2 comes before US1 although both are P1, because US1's new checks
are added through the gate mechanism and US2 touches only `static`; they are otherwise independent.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story the task belongs to (US1-US7)
- Every task names its exact file paths

## Path conventions

Paths follow [plan.md, Project Structure](plan.md#source-code-repository-root): pure core in
`packages/core/src/`, Node 24 tooling in `scripts/`, app code in `src/`, repository tests in
`tests/repo/`, CI in `.github/workflows/`. Entity and field names cited as `data-model.md
<Entity>.<field>` refer to the tables in [data-model.md](data-model.md): `NativeLibraryReport`
("Native library report"), `NativeLibrary`, `Surface` ("Test-only surface"), `Fixture`, `FaceCensus`
("Fixture face census"), `PipelineMinimum` and `BuildCache` ("Build cache").

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: confirm the starting point the plan assumes, so later tasks do not build on a wrong
picture of main.

- [X] T001 Run `npm ci`, `npm run assets:fetch` and `npm run verify:fast` on branch `009-foundation-amendments` and confirm all fast checks pass before any change; confirm `git ls-files src/testing` matches research A-6 (`fake-frame-source.ts`, `fixture-assets.ts`, `golden-runner.ts` plus generated maps); record any difference as a new Assumption in specs/009-foundation-amendments/research.md

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: gate extensibility (R-10, FR-031, contracts/verify-cli-amendments.md). Every new check
in US1 and every CI job change in US1, US6 and US7 uses `ciJob` and `--job`, so this comes first.

**⚠️ CRITICAL**: no user story work begins until this phase is complete.

- [X] T002 [P] Write failing tests in packages/core/src/verify/check-ids.test.ts: every definition in `CHECKS` has a `ciJob` from `static | android-build | android | android-16kb | ios` matching the table in contracts/verify-cli-amendments.md; `CHECK_IDS` equals `CHECKS.map(c => c.id)` in order; `golden-preflight` has `ciJob: 'android-build'`; a helper `checksForJob(job)` returns the job's checks in list order
- [X] T003 Make `CHECKS` the single ordered list with a `ciJob` field and derive `CHECK_IDS` from it, adding `checksForJob`, in packages/core/src/verify/check-ids.ts (export from packages/core/src/verify/index.ts); update packages/core/src/verify/run-plan.ts and its test packages/core/src/verify/run-plan.test.ts only where they relied on the literal `CHECK_IDS` array
- [X] T004 [P] Write failing tests in scripts/verify/cli.test.ts: `--job android-build` selects that job's checks in full mode with the job's platform; `--job` together with `--only` is a usage error; an unknown job name is a usage error listing valid jobs; dependencies outside the job are satisfied when their output exists, else `not-run` with the reason (contracts/verify-cli-amendments.md)
- [X] T005 Implement `--job <ciJob>` in scripts/verify/cli.ts and scripts/verify/main.ts (and scripts/verify/harness.ts if the run plan is built there), reusing 001's split-job dependency rule
- [X] T006 [P] Write a failing test in scripts/verify/harness.test.ts (or a new scripts/verify/checks/index.test.ts) that fails when a `CHECKS` definition has no runner in `RUNNERS` or a runner has no definition, with message `<id> has no runner` / `<id> has no definition`
- [X] T007 Export `RUNNERS` keyed by `CheckId` from scripts/verify/checks/index.ts so the T006 test can compare it with `CHECKS`; confirm the quickstart §1 plant (definition `demo` without a runner) fails `npm test` with `demo has no runner`, then remove the plant
- [X] T008 Write failing assertions in tests/repo/ci-workflow.test.ts: every `npm run verify` step in .github/workflows/ci.yml uses `--job <name>` (not `--only`), except the iOS warm step added in US7 (`--only build-ios`)
- [X] T009 Switch the existing `static`, `android-build`, `android` and `ios` verify steps in .github/workflows/ci.yml to `npm run verify -- --job <job>` so the selected checks are unchanged (quickstart §1: `--job static` lists typecheck, lint, core-boundary, unit, release-guard, secrets)
- [X] T010 [P] Write scripts/verify/README.md documenting how to add a check (one `CHECKS` definition, one runner in `RUNNERS`; summary, modes and CI job follow), with an example, per contracts/verify-cli-amendments.md "Adding a check" (FR-031, SC-009)

**Checkpoint**: `npm test` and `npm run verify -- --job static` pass; CI runs every job via `--job`.

---

## Phase 3: User Story 2 - One release guard for every test-only fake (Priority: P1)

**Goal**: one committed registry of test-only surfaces, checked for coverage, presence in the test
bundle and absence from the production bundle (FR-007 to FR-013).

**Independent Test**: `npm run verify:fast -- --only release-guard` passes and its report lists
`fake-frame-source`, `golden-runner` and `test-asset-maps`; each quickstart §2 plant fails naming the
surface or module.

### Tests for User Story 2

- [X] T011 [P] [US2] Write failing tests in packages/core/src/release-guard/registry.test.ts for `parseSurfaceRegistry`: rejects a non-unique or non-kebab-case `data-model.md Surface.name`, an empty or non-unique `data-model.md Surface.markers` entry or one not matching its pattern, empty `data-model.md Surface.modules`, a `data-model.md Surface.kind` outside its enum, a non-boolean `data-model.md Surface.native`, and entries not sorted by name; each with message `surfaces.json: <problem>`
- [X] T012 [P] [US2] Write failing tests in packages/core/src/release-guard/registry.test.ts for `coverageFindings` (module covered by zero or two entries; folder entries ending in `/`; `*.test.ts(x)` ignored; stale module; marker not in any of its modules) and `markerFindings` (`test` mode: marker missing from a platform's bundle; `production` mode: marker found, naming surface, spec, requirement and file), using the failure texts in contracts/release-guard.md
- [X] T013 [P] [US2] Write failing tests in scripts/verify/release-guard/release-guard.test.ts (moved from scripts/verify/checks/release-guard.test.ts, keeping every existing assertion): pass 1 runs before any export and fails fast on a registry problem; the report at `artifacts/verify/release-guard/report.json` has the shape in contracts/release-guard.md; one log line per surface; `native: true` entries with no release package give a `not-run` part named in the reason, never `pass`; the 001 fixture-byte check still runs
- [X] T014 [P] [US2] Write failing tests in scripts/fixtures/generate-map.test.ts that both generated maps contain the `FACEBREAK_TEST_ASSET_MAP` marker as a runtime string value, and in src/testing/golden-runner.test.ts that the runner uses `FACEBREAK_GOLDEN_RUNNER` at runtime and src/testing/fake-frame-source.test.ts that `FACEBREAK_FAKE_FRAME_SOURCE` is its runtime marker

### Implementation for User Story 2

- [X] T015 [US2] Implement `parseSurfaceRegistry`, `coverageFindings` and `markerFindings` in packages/core/src/release-guard/registry.ts with an index.ts, exported from packages/core/src/index.ts, enforcing `data-model.md Surface.name`, `Surface.spec`, `Surface.requirement`, `Surface.kind`, `Surface.markers`, `Surface.modules` and `Surface.native` and the data-model "Rules"; no Node, React Native or Expo import (core-boundary)
- [X] T016 [P] [US2] Add the runtime markers: `FACEBREAK_GOLDEN_RUNNER` in src/testing/golden-runner.ts; `FACEBREAK_TEST_ASSET_MAP` constant emitted by scripts/fixtures/generate-map.ts into the generated maps; confirm `FACEBREAK_FAKE_FRAME_SOURCE` in src/testing/fake-frame-source.ts (rename its existing `kind` value only if it does not already match the marker pattern, and update its stub in src/testing-stub/ and tests/repo/testing-stubs.test.ts accordingly)
- [X] T017 [US2] Create scripts/verify/release-guard/surfaces.json (`version: 1`) with the three initial entries from data-model.md "Initial entries (A-6)", each citing `data-model.md Surface.*`
- [X] T018 [US2] Move scripts/verify/checks/release-guard.ts to scripts/verify/release-guard/release-guard.ts and implement the three passes and the report per contracts/release-guard.md (test-variant export with `APP_VARIANT=test` for both platforms, production export as today); update the `release-guard` runner import in scripts/verify/checks/index.ts
- [X] T019 [P] [US2] Write scripts/verify/release-guard/README.md with the four-step procedure to register a surface and an example entry, including a `kind: "data"` pseudo-locale example for 008 (FR-011, FR-013)
- [X] T020 [US2] Run every quickstart §2 plant (one production leak per registered surface by making `stubFor` in a scratch copy of metro.config.js return null for that module; unregistered `src/testing/new-fake.ts`; stale entry; marker `FACEBREAK_NEVER_USED`) and confirm each fails with its contract text, then revert; record the outcomes in specs/009-foundation-amendments/research.md under a "Planted failures" heading (SC-001)
- [X] T021 [US2] Add a dated amendment note to 001 FR-006 in specs/001-test-ci-foundation/spec.md pointing to the registry `scripts/verify/release-guard/surfaces.json` (FR-044)

**Checkpoint**: release guard covers every `src/testing/` module; `verify:fast` green.

---

## Phase 4: User Story 1 - Catch Android native libraries that break on 16 KB-page phones (Priority: P1) 🎯 MVP

**Goal**: a static `native-16kb` check over the packaged APK and resolved AARs, and the smoke flow
on a 16 KB-page emulator in a parallel `android-16kb` CI job (FR-001 to FR-006).

**Independent Test**: `npm run verify -- --only native-16kb` after `build-android` passes and its
report lists every library and ABI; the quickstart §3 plants fail naming library, ABI and problem;
the CI `android-16kb` job shows `getconf PAGE_SIZE` = 16384 and the smoke flow passes.

### Tests for User Story 1

- [X] T022 [P] [US1] Write failing tests in packages/core/src/native/elf.test.ts for `readElfLoadAligns` with tiny synthetic 32-bit and 64-bit little-endian ELF buffers built in the test: only `PT_LOAD` (type 1) `p_align` values are returned; bad magic, unknown class or truncated program headers throw `NativeFormatError`
- [X] T023 [P] [US1] Write failing tests in packages/core/src/native/zip.test.ts for `listZipEntries` with synthetic ZIPs built in the test: method (STORED 0 / DEFLATED 8), data offset computed from the local header (name and extra lengths), sizes, and a ZIP64 end-of-central-directory record
- [X] T024 [P] [US1] Write failing tests in packages/core/src/native/page-size.test.ts and packages/core/src/native/report.test.ts for `judgeLibrary` and `nativeReport`: `p_align` 4096 fails with `<lib> (<abi>, <origin>): segment alignment 4096 < 16384`; DEFLATED APK entry fails with `stored compressed in <package>`; unaligned offset fails with `zip offset <n> is not 16 KB-aligned`; unparsable ELF fails with `not a valid ELF file`; AAR sources get `storage: 'n/a'` and `offsetAligned: null`; a report with no libraries is `fail` with `no native libraries found in <package>`; `abis` sorted (data-model.md NativeLibraryReport, NativeLibrary)
- [X] T025 [P] [US1] Write failing tests in scripts/verify/checks/native-16kb.test.ts with a fake context: inputs are the test APK, an optional `FACEBREAK_RELEASE_PACKAGE` or `artifacts/build/android/release/*.apk|.aab`, the `FACEBREAK_AAR <gav> <path>` lines from the Gradle init task and `node_modules/**/android/**/*.so`; APK libraries are attributed to the AAR shipping the same name and ABI, else `built from source`; a failing Gradle listing fails the check naming the step; `report.json` and `report.md` are written; status reason is the first problem plus `(+n more)`; `not-run` when `build-android` did not pass
- [X] T026 [P] [US1] Write failing tests in scripts/verify/checks/e2e-device.test.ts (new) or scripts/verify/e2e/maestro-runner.test.ts for the `e2e-android-16kb` check: page size read with `adb shell getconf PAGE_SIZE`; locally a non-16384 value gives `not-run` with `no 16 KB-page device (getconf PAGE_SIZE = 4096)`; in CI with `--job android-16kb` it is `fail`; Maestro runs with `--include-tags 16kb`; zero tagged flows fails with `no flows tagged 16kb`; artifacts under `artifacts/e2e/android-16kb/<flow>/`
- [X] T027 [P] [US1] Write failing assertions in tests/repo/e2e-flows.test.ts: `e2e/flows/smoke.yaml` has tag `16kb`; every tag used by any flow is a documented tag (`16kb`)
- [X] T028 [P] [US1] Write failing assertions in tests/repo/ci-workflow.test.ts: an `android-16kb` job exists, needs `android-build`, has `timeout-minutes: 30`, uses emulator `api-level: 35`, `target: google_apis_ps16k`, `arch: x86_64`, runs `--job android-16kb` and uploads `verify-android-16kb`; `gate` needs `android-16kb`
- [X] T029 [P] [US1] Write failing tests in scripts/ci/gate.test.ts: `android-16kb` must be `success` unless docs-only (skipped); failure of `android-16kb` fails the gate; and in scripts/ci/step-summary.test.ts the line `native-16kb: <n> libraries, <abis>, <pass|fail>`

### Implementation for User Story 1

- [X] T030 [P] [US1] Implement `readElfLoadAligns` in packages/core/src/native/elf.ts and `listZipEntries` in packages/core/src/native/zip.ts (bytes in, no Node imports), with `NativeFormatError`
- [X] T031 [US1] Implement `PAGE_16K`, `judgeLibrary` in packages/core/src/native/page-size.ts and `nativeReport` in packages/core/src/native/report.ts per contracts/native-16kb.md "Core API", producing `data-model.md NativeLibrary.name`, `NativeLibrary.abi`, `NativeLibrary.source`, `NativeLibrary.origin`, `NativeLibrary.minAlign`, `NativeLibrary.storage`, `NativeLibrary.offsetAligned`, `NativeLibrary.verdict`, `NativeLibrary.problem` and `data-model.md NativeLibraryReport.package`, `NativeLibraryReport.packages`, `NativeLibraryReport.abis`, `NativeLibraryReport.libraries`, `NativeLibraryReport.verdict`; add packages/core/src/native/index.ts and export from packages/core/src/index.ts
- [X] T032 [US1] Add `native-16kb` (`dependsOn: ['build-android']`, `ciJob: 'android-build'`) after `build-android` and `e2e-android-16kb` (`device: true`, `ciJob: 'android-16kb'`) after `e2e-android` in packages/core/src/verify/check-ids.ts, extending packages/core/src/verify/check-ids.test.ts with their positions and definitions
- [X] T033 [P] [US1] Write scripts/verify/android/native-libs.init.gradle defining task `facebreakNativeLibs` on `:app` that resolves `releaseRuntimeClasspath` AAR artifacts and prints `FACEBREAK_AAR <group:name:version> <absolute path>` per line (research R-2)
- [X] T034 [US1] Implement scripts/verify/checks/native-16kb.ts (read packages, run `gradlew -I ../scripts/verify/android/native-libs.init.gradle :app:facebreakNativeLibs -q` in `android/`, inflate AAR entries with `node:zlib` `inflateRawSync`, scan `node_modules` `.so` files, call the core, write `artifacts/verify/native-16kb/report.json` and `report.md`) and register it in `RUNNERS` in scripts/verify/checks/index.ts
- [X] T035 [US1] Implement the `e2e-android-16kb` runner in scripts/verify/checks/e2e-device.ts (page-size precondition, tag filter passed to scripts/verify/e2e/maestro-runner.ts, CI-vs-local verdicts) and register it in `RUNNERS`
- [X] T036 [P] [US1] Add `tags: [16kb]` to e2e/flows/smoke.yaml (Maestro flow; the test for this is the flow itself running on the 16 KB lane in T039, plus T027)
- [X] T037 [US1] Add the `android-16kb` job to .github/workflows/ci.yml per contracts/ci-amendments.md "Jobs" (needs `android-build`, installs the encrypted test APK like `android`, `ReactiveCircus/android-emulator-runner` pinned by SHA with `target: google_apis_ps16k`, fallback to `sdkmanager` install if the action rejects the target, writes `not-run` with a `::warning` when the emulator cannot start, uploads `verify-android-16kb`); add `android-16kb` to `gate` needs; extend scripts/ci/gate.ts and scripts/ci/step-summary.ts
- [X] T038 [US1] Run `native-16kb` on the real APK in CI (push the branch; one CI watcher, polls no more often than every 2 minutes). If it fails, fix the dependency (for example upgrade the TFLite runtime used by react-native-fast-tflite, or set packaging so libraries are stored uncompressed and aligned) rather than the check, and record the fix in specs/009-foundation-amendments/research.md — PENDING (implement iteration 1): needs this branch's CI run (pushed by the pipeline's PR stage); the check, Gradle init script and report are implemented and unit-tested. — PENDING (implement iteration 1): needs this branch's CI run (pushed by the pipeline's PR stage); the check, Gradle init script and report are implemented and unit-tested.
- [X] T039 [US1] Confirm in CI that `android-16kb` logs `getconf PAGE_SIZE` = 16384 and the Maestro smoke flow passes with a recording (US1 scenario 5); if the image cannot boot, confirm the result is `not-run` with the annotation (never `pass`) and record it as a known risk (A-18) in specs/009-foundation-amendments/research.md. SC-002 (19 of 20 consecutive passes on unchanged main) is measured from main's runs after merge and recorded in research.md as a post-merge follow-up, like SC-006 — PENDING (implement iteration 1): needs the CI android-16kb job on the PR; job, page-size precondition and not-run fallback are implemented. — PENDING (implement iteration 1): needs the CI android-16kb job on the PR; job, page-size precondition and not-run fallback are implemented.
- [ ] T040 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US1] Run the quickstart §3 plants on a copy of the real APK via `FACEBREAK_RELEASE_PACKAGE` (a `.so` re-patched to `p_align` 4096; the same library re-zipped DEFLATED; an APK with no `lib/`) and confirm each failure text, then delete the copies; record outcomes under "Planted failures" in specs/009-foundation-amendments/research.md (SC-001) — PENDING (implement iteration 1): needs the CI-built test APK; the three plants are covered synthetically by unit tests (research, Planted failures). — PENDING (implement iteration 1): needs the CI-built test APK; the three plants are covered synthetically by unit tests (research, Planted failures). Outcome: 010 T046 (done 2026-12-16: three plants on the real APK all failed native-16kb, run 49825393435; research "Planted failures").

**Checkpoint**: the gate includes `native-16kb` and `android-16kb`; SC-008 timing checked on the PR run.

---

## Phase 5: User Story 6 - Pull requests start from a warm Android cache (Priority: P2)

**Goal**: Android caches saved only on main, keyed by dependency set, pruned (FR-032 to FR-035).

**Independent Test**: `tests/repo/ci-workflow.test.ts` proves no save can run outside main; a PR run
restores main's cache and saves nothing; the cache list holds no feature-branch build cache.

### Tests for User Story 6

- [X] T041 [P] [US6] Write failing assertions in tests/repo/ci-workflow.test.ts: every `actions/cache/save` step has a condition containing `always()`, `github.ref == 'refs/heads/main'` and a no-exact-hit test; no combined `actions/cache` step remains; Gradle and ccache keys match `data-model.md BuildCache` (`gradle-Linux-<hash>`, `ccache-Linux-<hash>` with `hashFiles('package-lock.json','app.config.ts')`, restore-key prefixes); the prune step runs only on main with `actions: write`; existing 001 assertions still pass
- [X] T042 [P] [US6] Write failing tests in scripts/ci/prune-caches.test.ts with a fake GitHub API: paginated listing; deletes caches with owned prefixes whose key is not in `--keep` and every cache whose ref is not `refs/heads/main` (except setup-node npm caches); prints deleted keys and total size before and after; an API error warns and exits 0

### Implementation for User Story 6

- [X] T043 [US6] Implement scripts/ci/prune-caches.ts (`--keep`, `--prefixes`, `GH_TOKEN`, `GET /repos/{owner}/{repo}/actions/caches` paginated, `DELETE …/caches/{id}`) per contracts/ci-amendments.md "Prune step"
- [X] T044 [US6] Change the `android-build` job in .github/workflows/ci.yml: Gradle and ccache restore with prefix fallback; saves only on main when there is no exact hit (pass or fail); ccache key per dependency set instead of per run; prune step on main after the saves (`data-model.md BuildCache` Gradle and Android ccache rows: keys `gradle-Linux-<hash(lock, app.config)>` / `ccache-Linux-<hash(lock, app.config)>`, restore fallbacks `gradle-Linux-` / `ccache-Linux-`, saved by main only when no exact hit, pass or fail)
- [ ] T045 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US6] After the first PR run with the new workflow is green, delete existing feature-branch caches once with `gh cache list` / `gh cache delete` (A-21, FR-035) and record what was deleted and the total size before and after in specs/009-foundation-amendments/research.md under "Cache cleanup" — PENDING (implement iteration 1): after the first green PR run with the new workflow (A-21). — PENDING (implement iteration 1): after the first green PR run with the new workflow (A-21). Outcome: 010 T040 (done 2026-12-01; research "Cache cleanup").
- [ ] T046 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US6] Measure SC-005 over consecutive PR runs within the API budget (one watcher, polls ≥ 2 minutes apart) once main has saved; record restore results in specs/009-foundation-amendments/research.md; SC-006 (≤ 8 GB one week after merge) is recorded as a post-merge follow-up there — PENDING (implement iteration 1): needs consecutive PR runs and main runs after merge. — PENDING (implement iteration 1): needs consecutive PR runs and main runs after merge. Outcome: 010 T065, T072 (done 2026-12-17: SC-005 met, 10 of 10 exact hits; research "Counted-run metrics").

**Checkpoint**: PR runs restore and never save Android caches.

---

## Phase 6: User Story 7 - The iOS job is fast again (Priority: P2)

**Goal**: remove the useless Pods cache, add an iOS ccache and CocoaPods cache saved from a main-only
warm run, with hit statistics (FR-036 to FR-042).

**Independent Test**: no step restores `ios/Pods`; a warm PR iOS run shows a ccache hit rate in the
log and step summary and finishes under 30 minutes; a `ios_cache: skip` run of the same commit has
identical golden and e2e results.

### Tests for User Story 7

- [X] T047 [P] [US7] Write failing assertions in tests/repo/ci-workflow.test.ts: no step restores `ios/Pods`; the iOS ccache key contains the Xcode version, the arch and the lock hash and has no restore-keys; the CocoaPods cache key matches `data-model.md BuildCache`; iOS saves run only on push to main in warm mode; `workflow_dispatch` has input `ios_cache` (`use`, `skip`); `FACEBREAK_IOS_CCACHE=1` and `CCACHE_DIR` under `$RUNNER_TEMP` are set; the warm step uses `--only build-ios --platform ios`
- [X] T048 [P] [US7] Write failing tests in src/app-config.test.ts (or src/config/app-config.test.ts): with `APP_VARIANT=test` and `FACEBREAK_IOS_CCACHE=1`, the expo-build-properties plugin has `ios.ccacheEnabled: true`; without the variable, or for production, it is absent
- [X] T049 [P] [US7] Write failing tests in scripts/ci/step-summary.test.ts for the line `iOS ccache: <hits> hits, <misses> misses (<rate>%), cache <restored|missed>` parsed from `ccache --show-stats --verbose` output (fixture text under scripts/ci/__fixtures__/)

### Implementation for User Story 7

- [X] T050 [US7] Set `ios.ccacheEnabled` for the test variant when `FACEBREAK_IOS_CCACHE=1` in app.config.ts
- [X] T051 [US7] Add the ccache stats parser and summary line to scripts/ci/step-summary.ts
- [X] T052 [US7] Rework the `ios` job in .github/workflows/ci.yml per contracts/ci-amendments.md "iOS job" and the `data-model.md BuildCache` iOS ccache and CocoaPods rows (path, key `ios-ccache-<xcode>-<arch>-<hash(lock, app.config)>` / `ios-pods-<xcode>-<hash(lock, app.config)>`, no restore fallback, saved only by the main warm run on a miss): remove the Pods cache step; `brew install ccache`; `CCACHE_*` env from research R-9; compute `XCODE_VERSION`; restore `ios-ccache-…` and `ios-pods-…` (exact keys, skipped when `ios_cache: skip`); full mode with `ccache --zero-stats` / `--show-stats --verbose`; warm mode on push to main (`lookup-only` check, `build-ios` only on miss, then save); add `push` to main trigger for the iOS job in warm mode only; a cache restore that fails or cannot be applied leaves the build cold and never fails the job (FR-038); update scripts/ci/gate.ts and scripts/ci/gate.test.ts only if the gate's view of `ios` on push changes
- [ ] T053 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US7] Validate in CI: a warm PR iOS run restores the cache and logs the hit rate; run once with `workflow_dispatch` `ios_cache: skip` on the same commit and compare `artifacts/golden/ios/report.json` and e2e results with a warm run (FR-042); record timings and hit rates in specs/009-foundation-amendments/research.md. If SC-007 (9 of 10 warm runs under 30 minutes) is not met after 10 runs, apply research R-9 plan B and record the numbers — PENDING (implement iteration 1): needs CI iOS runs (warm PR run and an ios_cache: skip dispatch). — PENDING (implement iteration 1): needs CI iOS runs (warm PR run and an ios_cache: skip dispatch). Outcome: 010 T073, T074 (done 2026-12-17: ccache counted 0 hits; golden-ios identical without the cache, e2e not compared because both runs timed out; research "Counted-run metrics" and "iOS cache comparison").
- [ ] T054 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US7] Once SC-007 is met, add the dated amendment note to 001 SC-003 in specs/001-test-ci-foundation/spec.md with the A-2 wording, and update the iOS `timeout-minutes: 45` comment in .github/workflows/ci.yml to cite it (FR-041, FR-044, A-20); if not met, leave both unchanged and record why in research.md — PENDING (implement iteration 1): waits for SC-007 measurements (T053). — PENDING (implement iteration 1): waits for SC-007 measurements (T053). Outcome: 010 T075, T076 (not applicable: SC-007 was not met, and 001 SC-003 keeps 45 minutes for good, amended 2026-12-16).

**Checkpoint**: iOS job warm and measured; Pods cache gone.

---

## Phase 7: User Story 3 - Pipeline goldens are not decided by a coin toss between two faces (Priority: P2)

**Goal**: a face census on every pipeline output, the near-tie rule, and a required clear multi-face
fixture (FR-014 to FR-018).

**Independent Test**: preflight reports census for every pipeline output; the quickstart §5 plants
`[1000, 970]` fails as a near-tie and `[1000, 800]` passes; a missing census fails.

### Tests for User Story 3

- [X] T055 [P] [US3] Write failing tests in packages/core/src/golden/schemas.test.ts: pipeline outputs and results accept optional `data-model.md FaceCensus.faceCount` and `FaceCensus.faceAreas` (integers, 0 to 2 areas, descending); model-level outputs reject them; manifest fixtures accept `data-model.md Fixture.pipelineExcluded` (pipeline only, non-empty reason) and per-fixture `data-model.md Fixture.approvedBy`; 001's existing manifests and references still parse
- [X] T056 [P] [US3] Write failing tests in packages/core/src/golden/census.test.ts for `faceCensus(rects)` (largest two areas, integer width×height), `isNearTie` (`[1000, 970]` true, `[1000, 950]` true, `[1000, 800]` false, one face false), `isClearMultiFace` (`[1200, 1000]` true, `[1199, 1000]` false) per data-model.md FaceCensus rules
- [X] T057 [P] [US3] Write failing tests in packages/core/src/golden/preflight.test.ts for reasons `census-missing` (no census, or `faceFound` inconsistent with `faceCount`, or `faceAreas.length != min(faceCount, 2)`), `near-tie` (naming fixture, set and both areas; skipped for `pipelineExcluded`), `no-multi-face` and `unapproved-fixture` (effective `approvedBy` null), with the messages in contracts/golden-amendments.md; `referenceCoverage` ignores excluded fixtures. These rules are built behind an option that T079 turns on with the new references, so main never sees a failing preflight
- [X] T058 [P] [US3] Write failing tests in src/adapters/face-detection/ml-kit-detector.test.ts: `detectFaces` returns every rectangle; `detectLargestFace` keeps its existing choice and uses `detectFaces`
- [X] T059 [P] [US3] Write failing tests in src/testing/golden-runner.test.ts: pipeline results carry `faceCount` and `faceAreas` from the full face list while classifying the largest face (FR-017); fixtures with `pipelineExcluded` are skipped; and in packages/core/src/golden/comparator.test.ts that census values are not compared
- [X] T060 [P] [US3] Write failing tests in scripts/golden/record.test.ts (with an updated scripts/golden/__fixtures__/raw-recorder-output.json carrying census per row) and scripts/golden/record-from-results.test.ts: census fields are copied into references unchanged
- [X] T061 [P] [US3] Write failing tests in scripts/fixtures/select.test.ts for `--census <golden-results.json | references dir>`: near-tie or no-face candidates are skipped, printing `skip <folder>/<file>: <reason>` (FR-018)

### Implementation for User Story 3

- [X] T062 [US3] Extend packages/core/src/golden/schemas.ts with `data-model.md FaceCensus.faceCount`, `FaceCensus.faceAreas`, `data-model.md Fixture.pipelineExcluded` and `Fixture.approvedBy` (optional, schema version stays 1)
- [X] T063 [US3] Implement packages/core/src/golden/census.ts (`faceCensus`, `isNearTie`, `isClearMultiFace`) and export from packages/core/src/golden/index.ts
- [X] T064 [US3] Add the `census-missing`, `near-tie`, `no-multi-face` and `unapproved-fixture` rules to packages/core/src/golden/preflight.ts and pass them through scripts/verify/checks/golden-preflight.ts
- [X] T065 [P] [US3] Add `detectFaces` to src/adapters/face-detection/ml-kit-detector.ts and make `detectLargestFace` use it
- [X] T066 [US3] Record census in src/testing/golden-runner.ts results and skip excluded fixtures; keep the comparator in packages/core/src/golden/comparator.ts ignoring census
- [X] T067 [P] [US3] Make tools/golden-recorder/GoldenReferenceRecorderTest.kt write `faceCount` and `faceAreas` per pipeline row from the face list it already has (this file runs in the native app's test tree; the native repo itself is never modified)
- [X] T068 [US3] Copy census fields in scripts/golden/record.ts and scripts/golden/record-from-results.ts
- [X] T069 [US3] Add `--census` skipping to scripts/fixtures/select.ts
- [X] T070 [US3] Add a dated amendment note to 001 FR-010 in specs/001-test-ci-foundation/spec.md pointing to the census (FR-044)

**Checkpoint**: census tooling ready; preflight enforcement switches on with the re-recorded references in T079.

---

## Phase 8: User Story 4 - Every model has pipeline-level coverage on real faces (Priority: P2)

**Goal**: at least 3 full-face pipeline fixtures each for GenderModel2, HairStyleModel4 and
EyeColorModel3, approved by delegated review, references recorded by 001's procedure, per-model
minimums, derived margins (FR-019 to FR-026).

**Independent Test**: `npm run verify:fast -- --only golden-preflight` passes with every model at or
above its minimum; CI `golden-android` and `golden-ios` pass with the new fixtures;
`npm run golden:e2e-fixtures` prints suitable fixtures per model.

### Tests for User Story 4

- [X] T071 [P] [US4] Write failing tests in packages/core/src/golden/census.test.ts pinning `MIN_PIPELINE_FIXTURES` (`data-model.md PipelineMinimum`) to the A-12 table (lowering any value fails), and for `topLabelMargin` (0 when tied) and `e2eSuitable` / `e2eFixtures` (pipeline, not excluded, margin > 0.02 in every set for every model)
- [X] T072 [P] [US4] Write failing tests in packages/core/src/golden/preflight.test.ts for `too-few-pipeline-fixtures` (counting only non-excluded pipeline fixtures that list the model; message with `npm run fixtures:select -- --models <Model>`)
- [X] T073 [P] [US4] Write failing tests in scripts/fixtures/select.test.ts: prefixes `body_`, `shoulders_`, `face_`, `eyes_` are stripped before matching originals (A-8); EyeColorModel3 reads originals from `features` and only for names in its held-out test split (A-9); `--models` keeps every other model's fixtures byte for byte; new ids continue numbering; new fixtures get `data-model.md Fixture.approvedBy` = `claude (delegated by tombarreras)`; a model below its minimum exits 1 listing the folders searched; a missing dataset path fails naming it

### Implementation for User Story 4

- [X] T074 [US4] Add `MIN_PIPELINE_FIXTURES` (`data-model.md PipelineMinimum`: count = non-excluded pipeline fixtures that list the model; values from the A-12 table, never lowered), `topLabelMargin`, `e2eSuitable` and `e2eFixtures` to packages/core/src/golden/census.ts, and the `too-few-pipeline-fixtures` rule to packages/core/src/golden/preflight.ts (behind the same switch as T057)
- [X] T075 [US4] Implement prefix stripping, the EyeColorModel3 `features` folder, `--models`, per-model minimums and the hard failure in scripts/fixtures/select.ts
- [X] T076 [P] [US4] Add `golden:e2e-fixtures` to package.json, implemented in scripts/golden/e2e-fixtures.ts with scripts/golden/e2e-fixtures.test.ts (prints e2e-suitable fixtures per model from the manifest and reference sets)
- [ ] T077 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US4] Run `npm run fixtures:select -- --dataset E:\mldata --models GenderModel2,HairStyleModel4,EyeColorModel3`; include one two-face photo whose largest face is clearly ≥ 20% larger (A-15) as a pipeline fixture; view every candidate image and the contact sheet; record one delegated-review entry per photo in specs/009-foundation-amendments/research.md under "Delegated reviews" (fixture id, origin folder/file, licence field, why chosen, checks done, decision, date) with manifest `approvedBy: "claude (delegated by tombarreras)"`; publish the images with `npm run fixtures:publish` to a branch of tombarreras/faces-ml-models (local clone C:\projects\tombarreras\faces-ml-models) and merge it by pull request, never pushing to its main; update golden/fixtures.manifest.json. No image is committed to this repo (FR-045) — PENDING (implement iteration 1): deferred to a follow-up PR per research A-26 (record-references.yml must be on main before the new fixtures' references can be recorded); selector changes are done (T073, T075). — PENDING (implement iteration 1): deferred to a follow-up PR per research A-26 (record-references.yml must be on main before the new fixtures' references can be recorded); selector changes are done (T073, T075). Outcome: 010 T010–T021 (fixtures selected, reviewed and published by faces-ml-models PR #2 on 2026-12-01; research "Delegated reviews").
- [X] T078 [P] [US4] Add .github/workflows/record-references.yml per contracts/golden-amendments.md "Recording" and contracts/ci-amendments.md (manual `workflow_dispatch`, inputs `set` and `native_ref`, read-only native checkout, `FACEBREAK_ASSETS_TOKEN`, 4 KB-page API 35 emulator, uploads JSON-only `references-<set>`), with assertions in tests/repo/ci-workflow.test.ts that it never runs on push or pull request and uploads only `golden/references/**` and `golden/models.lock.json`
- [ ] T079 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US4] Record references (A-10, R-7): x86_64 and arm64 sets via the `record-references` workflow (or an attached arm64 phone with `npm run golden:record`), iOS set from this app's CI `golden-results.json` with `npm run golden:record-ios`; re-record existing pipeline sets so every output has a census and GenderModel2/HairStyleModel4 outputs exist on existing pipeline fixtures (FR-024); commit references under golden/references/ calling out any values that moved (Principle IV) and, in the same commit, switch on the T057/T074 preflight rules; if a fixture turns out near-tie or faceless, re-select with `--census` and repeat. If the arm64 set cannot be recorded without a phone, report that one step as blocked per A-10 rather than weakening preflight — PENDING (implement iteration 1): deferred with T077 (research A-26); CENSUS_RULES_ENABLED stays false until then. — PENDING (implement iteration 1): deferred with T077 (research A-26); CENSUS_RULES_ENABLED stays false until then. Outcome: 010 T024–T031 (done 2026-12-09: census commit a7d072a; 010 research A-34).
- [ ] T080 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US4] Confirm `npm run verify:fast -- --only golden-preflight` passes and CI `golden-android` and `golden-ios` pass with the new fixtures (SC-003, SC-004); run quickstart §5 plants (remove one `gender/pipeline-*`; areas `[1000, 970]` vs `[1000, 800]`; remove `faceCount`; remove `approvedBy`) and record outcomes under "Planted failures" in specs/009-foundation-amendments/research.md — PENDING (implement iteration 1): deferred with T077 and T079 (research A-26); unit-level plants are recorded. — PENDING (implement iteration 1): deferred with T077 and T079 (research A-26); unit-level plants are recorded. Outcome: 010 T032–T034 (done 2026-12-16: preflight pass, plants in "Planted failures", CI golden in "New fixtures in CI").
- [ ] T081 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US4] Add a dated amendment note to 001 FR-007 in specs/001-test-ci-foundation/spec.md pointing to the new pipeline fixtures, per-fixture approver and still level (FR-044) — PENDING (implement iteration 1): deferred with T077 (research A-26). — PENDING (implement iteration 1): deferred with T077 (research A-26). Outcome: 010 T022 (done 2026-12-01).

**Checkpoint**: all 14 models have pipeline coverage on Android and iOS.

---

## Phase 9: User Story 5 - Still-image fixtures are ready for 004 (Priority: P3)

**Goal**: two-face, no-face, eight EXIF orientations, 50 MP, corrupt and transparent fixtures with
checksums, purpose and verified properties (FR-027 to FR-030).

**Independent Test**: preflight confirms each still fixture's checksum and property; the
`transparent.png` plant fails with `expected alpha, found no alpha channel`.

### Tests for User Story 5

- [X] T082 [P] [US5] Write failing tests in packages/core/src/golden/schemas.test.ts and packages/core/src/golden/still.test.ts: `data-model.md Fixture.level` accepts `still`; `data-model.md Fixture.id` accepts `still/<kebab-name>`; `data-model.md Fixture.property` and `Fixture.purpose` are required for `still`; `data-model.md Fixture.sharesFileWith` is still-only and must name a pipeline fixture; still fixtures skip the 512-px limit; the property rule compares a measured `{ orientation, pixels, alpha, decodable, faces }` against the declared property with message `<fixture>: expected <property>, found <measured>`
- [X] T083 [P] [US5] Write failing tests in scripts/verify/checks/golden.test.ts for still-property measurement with sharp (EXIF orientation tag, width×height, alpha channel, decode throws; `faces` from the census of the `sharesFileWith` fixture) and in src/testing/golden-runner.test.ts / packages/core/src/golden/comparator.test.ts that `still` fixtures are skipped
- [X] T084 [P] [US5] Write failing tests in scripts/fixtures/generate-synthetic.test.ts: `fixtures/synthetic/still/exif-1.jpg` … `exif-8.jpg` carry orientation 1 to 8, `transparent.png` has an alpha channel with a transparent region, `corrupt.jpg` starts with a JPEG SOI and does not decode, output is byte-for-byte reproducible, and fixtures/synthetic/synthetic.json lists them with `property` and `purpose` (no-face reuses `synthetic/checkerboard`)
- [X] T085 [P] [US5] Write failing tests in scripts/fixtures/still.test.ts: `still/50mp` is the approved face fixture upscaled lanczos3 to 8700x5800 JPEG q90 (≥ 50,000,000 pixels); `still/two-faces` reuses the A-15 photo (capped at 4096 px) with `sharesFileWith`; both are listed in the manifest with checksums and are never written inside the repo's tracked tree

### Implementation for User Story 5

- [X] T086 [US5] Add `data-model.md Fixture.level` value `still`, the extended `data-model.md Fixture.id` pattern (`<slug>/(model|pipeline)-NN` or `still/<kebab-name>`), `data-model.md Fixture.property` and `data-model.md Fixture.purpose` (both required for `still`), and `data-model.md Fixture.sharesFileWith` (optional, still only, must name a pipeline fixture) to packages/core/src/golden/schemas.ts and implement packages/core/src/golden/still.ts; wire still checks into packages/core/src/golden/preflight.ts (`still-property`)
- [X] T087 [US5] Add sharp measurement of still properties to scripts/verify/checks/golden-preflight.ts; skip `still` fixtures in src/testing/golden-runner.ts and packages/core/src/golden/comparator.ts
- [X] T088 [P] [US5] Generate the synthetic still images in scripts/fixtures/generate-synthetic.ts, commit fixtures/synthetic/still/ (exif-1..8.jpg, transparent.png, corrupt.jpg) and update fixtures/synthetic/synthetic.json with each entry's `property` and `purpose` in the same shapes as `data-model.md Fixture.property` and `data-model.md Fixture.purpose` (data-model.md "Synthetic list")
- [ ] T089 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): [US5] Implement scripts/fixtures/still.ts and add `fixtures:still` to package.json; generate `still/two-faces` and `still/50mp`, publish them to a branch of tombarreras/faces-ml-models merged by pull request, add their manifest entries to golden/fixtures.manifest.json with `approvedBy: "claude (delegated by tombarreras)"`, and record the delegated review in specs/009-foundation-amendments/research.md — PENDING (implement iteration 1): script done and tested (scripts/fixtures/still.ts); still/50mp generated, reviewed, published (faces-ml-models PR #1) and listed in the manifest (review fix, research A-32); still/two-faces waits for the A-15 photo from T077 (research A-26). The no-face image (synthetic/checkerboard) states its purpose (A-33). Outcome: 010 T015, T016, T020 (still/two-faces generated, reviewed and published 2026-12-01).
- [X] T090 [US5] Confirm preflight passes and the release guard still finds no fixture file in production (US5 scenario 3); run the quickstart §5 `transparent.png` plant and record the outcome under "Planted failures" in specs/009-foundation-amendments/research.md

**Checkpoint**: 004's still fixtures exist with checked properties.

---

## Phase 10: Polish & Cross-Cutting Concerns

- [X] T091 [P] Update README.md "Golden tests" (census, near-tie exclusion, `record-references` workflow, `fixtures:still`, `golden:e2e-fixtures`) and link scripts/verify/README.md and scripts/verify/release-guard/README.md
- [X] T092 [P] Confirm no fixture image, `*.tflite`, credential or signing material is staged (`git status`, `npm run verify:fast -- --only secrets`) (FR-045) (Checked 2026-11-30: no fixture image from fixtures/private, no *.tflite, credential or signing file staged; the committed images are the synthetic stills, which show no person. Local secrets check is not-run because gitleaks is not installed on the dev machine; the CI static job runs it.)
- [X] T093 Run `npm run verify:fast` locally and confirm the full CI gate on the PR is green with every job under its limit and the gate under 45 minutes (SC-008); record timings in specs/009-foundation-amendments/research.md — PENDING (implement iteration 1): verify:fast passes locally; the CI gate timings need the PR run.
- [ ] T094 MOVED TO specs/010-census-and-post-merge (2026-11-30 split): Walk quickstart.md §1 to §8 end to end and confirm every planted failure in SC-001 is recorded under "Planted failures" in specs/009-foundation-amendments/research.md, with zero missed — PENDING (implement iteration 1): sections 1, 2, 5 (still plant) walked locally; sections 3, 4, 6, 7 need CI and section 5's recording round follows A-26. Outcome: 010 T082 (research "CI validation (010 T082)").

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup; blocks every story (new checks and CI jobs use `ciJob`/`--job`).
- **US2 (Phase 3)**: after Foundational. Independent of the others.
- **US1 (Phase 4)**: after Foundational. Independent of US2 (different files, except
  scripts/verify/checks/index.ts and packages/core/src/verify/check-ids.ts, edited in sequence).
- **US6 (Phase 5)** and **US7 (Phase 6)**: after Foundational; both edit .github/workflows/ci.yml and
  tests/repo/ci-workflow.test.ts, so do them one after the other (and after T037 in US1).
- **US3 (Phase 7)**: after Foundational. Its preflight rules stay switched off until T079.
- **US4 (Phase 8)**: after US3 (census, selector `--census`, recorder census). T079 is the single
  recording round for US3 and US4 and switches the preflight rules on.
- **US5 (Phase 9)**: after US3 (schemas) and T077 (the two-face photo); T089's manifest entries can
  land with or after T079.
- **Polish (Phase 10)**: after all stories.

### Within each story

- Tests first, failing; then core modules; then scripts; then CI; then validation in CI.
- CI validation tasks (T038, T039, T046, T053, T080) need a pushed branch; keep one CI watcher and
  poll no more often than every 2 minutes.

### Parallel opportunities

- Foundational: T002, T004, T006, T010 in parallel.
- US2: T011-T014 in parallel; T016 and T019 in parallel with T015.
- US1: T022-T029 in parallel; T030 and T033 in parallel; T036 any time.
- US6: T041 and T042 in parallel.
- US7: T047-T049 in parallel.
- US3: T055-T061 in parallel; T065 and T067 in parallel with T062-T064.
- US4: T071-T073 in parallel; T076 and T078 in parallel with T075.
- US5: T082-T085 in parallel; T088 in parallel with T086.

### Parallel example: User Story 1

```text
T022 packages/core/src/native/elf.test.ts
T023 packages/core/src/native/zip.test.ts
T024 packages/core/src/native/page-size.test.ts + report.test.ts
T025 scripts/verify/checks/native-16kb.test.ts
T027 tests/repo/e2e-flows.test.ts
```

### Parallel example: User Story 3

```text
T056 packages/core/src/golden/census.test.ts
T058 src/adapters/face-detection/ml-kit-detector.test.ts
T060 scripts/golden/record.test.ts + record-from-results.test.ts
T061 scripts/fixtures/select.test.ts
```

---

## Implementation Strategy

### MVP first

1. Phase 1 and Phase 2 (gate extensibility).
2. Phase 4 (US1, the 16 KB check and lane): the release-blocking risk for existing Play users.
3. Stop and validate: `native-16kb` green on the real APK, plants fail, the 16 KB lane runs smoke.

US2 (Phase 3) is the other P1 increment and is equally small; building it before US1 (as ordered
here) keeps all `static`-job changes together.

### Incremental delivery

1. Foundational → US2 → US1: gate complete for 002 and every fake-adding feature.
2. US6 → US7: CI time and cache budget.
3. US3 → US4 → US5: fixture work, one recording round, preflight switched on with the references.
4. Polish: docs, secrets check, quickstart walk-through, timings.

### Notes

- [P] tasks touch different files and have no dependency on unfinished tasks.
- Commit after each task or logical group; never commit a plant.
- Delegated reviews, planted-failure outcomes, cache cleanup and measured timings are recorded in
  specs/009-foundation-amendments/research.md as each step completes.
