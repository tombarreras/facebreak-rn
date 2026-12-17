---

description: "Task list for 010: face census, new pipeline fixtures and post-merge validation"
---

# Tasks: Face census, new pipeline fixtures and post-merge validation

**Input**: Design documents from `specs/010-census-and-post-merge/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required by the constitution. Every task that changes behaviour is paired with the test that
proves it: Jest (`core` project or `scripts/**/*.test.ts`, `tests/repo/`) for logic and tooling, golden
tests (`golden-preflight`, CI `golden-android`, `golden-ios`) for references and fixtures, Maestro (the
existing flows on the Android emulators and the iOS simulator) for anything that touches how flows run.
Test tasks come first in each story and must fail before the paired implementation task.

**Organization**: by user story. US1 and US2 are both P1 and share one recording round: the census
commit (FR-002) must contain the references of the new fixtures, so US2's fixture selection (Phase 4)
comes before the recording round (Phase 5), as research R-1 and A-7 require.

**Moved 009 tasks (FR-003)**: each is named in the task that delivers it: T040 → T046, T045 → T040,
T046 → T072, T053 → T073/T074, T054 → T076, T077 → T010–T021, T079 → T024–T031, T080 → T032–T034,
T081 → T022, T089 (`still/two-faces` half) → T015, T016, T020, T094 (CI sections) → T082.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 to US4 from spec.md

## Path Conventions

Expo app at the repo root, pure logic in `packages/core/src/` (Node Jest project `core`), I/O in
`scripts/`, repository tests in `tests/repo/`, CI in `.github/workflows/`. No app (`src/`) change.

---

## Phase 1: Setup

**Purpose**: confirm the starting state that research A-5 describes before anything depends on it.

- [X] T001 Confirm the branch is `010-census-and-post-merge` and up to date with `origin/main` (009 merge 1dfa5e8), run `npm ci` and `npm run verify:fast`, and confirm every check passes (`secrets` may be `not-run`); if main has moved on, merge `origin/main` into the branch (never rebase pushed commits)
- [X] T002 Confirm the main-branch state of research A-5 with `git grep -n "CENSUS_RULES_ENABLED = " packages/core/src/golden/preflight.ts` (`false`), `grep -c faceCount golden/references/*/pipeline/*.json golden/references/pipeline/*.json` (0 everywhere), and `.github/workflows/record-references.yml` present; record any difference as a new Assumption in specs/010-census-and-post-merge/research.md

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: the pull request every counted run and every dispatched run is measured against.

- [X] T003 Push the branch and open a **draft** pull request against main (`gh pr create --draft`, no attribution lines); note its number in specs/010-census-and-post-merge/research.md under a new "Runs" section (research A-6, A-13) (Deferred: this implement stage may not push; the pipeline's PR stage opens the pull request, research A-20) (Done: PR #7)
- [X] T004 Check once (`gh run view 46678829077 --json status,conclusion`) whether main's first post-merge run has finished; it saves the warm caches and runs the first prune, and T040 and every counted run (Phase 8) wait for it (research A-5, A-14). Start one CI watcher only if needed, polling no more often than every 2 minutes

**Checkpoint**: tooling work (Phases 3, 6, 7 tests and code) can start; CI measurement waits for T004.

---

## Phase 3: User Story 1 (part 1) - Reference drift report (Priority: P1)

**Goal**: a mechanical list of every reference value that the recording round moves, for the census
commit message (Principle IV, spec edge case "Recording changes existing values", research R-2).

**Independent Test**: `npx jest packages/core/src/golden/drift.test.ts scripts/golden/drift.test.ts`
passes; `npm run golden:drift -- --base origin/main` on an unchanged tree prints
`no value moved by more than 0.02` and exits 0.

### Tests for User Story 1 (part 1)

- [X] T005 [P] [US1] Write failing unit tests for `referenceDrift(before, after, tolerance)` in packages/core/src/golden/drift.test.ts covering each `data-model.md` Reference drift entry.kind (`score` only when |`delta`| > tolerance per Reference drift entry.delta, `top-label`, `face-found`, `input-hash`, `added`, `removed`, and `census` only between two census-bearing files; census fields appearing for the first time produce no entry), plus Reference drift entry.file, Reference drift entry.fixtureId, Reference drift entry.model, Reference drift entry.label, Reference drift entry.before and Reference drift entry.after values, and a score moved by exactly 0.02 producing no entry
- [X] T006 [P] [US1] Write failing tests for the `golden:drift` CLI in scripts/golden/drift.test.ts using fixtures in scripts/golden/__fixtures__/: lists entries per file as Markdown, added files compare against nothing, summary line `N values moved by more than 0.02 in M files` or `no value moved by more than 0.02`, `--tolerance` honoured, exit 0 on drift, exit 1 naming the file on an unreadable or schema-invalid reference (contracts/recording-round.md "golden:drift")

### Implementation for User Story 1 (part 1)

- [X] T007 [US1] Implement `referenceDrift` in packages/core/src/golden/drift.ts (pure; no Node, React Native or Expo import) returning `data-model.md` Reference drift entry records (Reference drift entry.file, Reference drift entry.fixtureId, Reference drift entry.model, Reference drift entry.kind including `census`, Reference drift entry.label, Reference drift entry.before, Reference drift entry.after, and Reference drift entry.delta only when |delta| > tolerance), and export it from packages/core/src/golden/index.ts; T005 passes and `core-boundary` stays green
- [X] T008 [US1] Implement scripts/golden/drift.ts (reads changed files under `golden/references/` with `git diff --name-only <base>` and `git show <base>:<path>`, validates with the existing reference schema, prints Markdown) and add `"golden:drift": "node scripts/golden/drift.ts"` to package.json; T006 passes
- [X] T009 [US1] Run `npm run verify:fast`, commit the drift tooling and push (iteration 1: committed locally; the push is left to the pipeline's PR stage, research A-20)

**Checkpoint**: the drift report is available for the census commit.

---

## Phase 4: User Story 2 - New pipeline fixtures selected, reviewed and published (Priority: P1)

**Goal**: at least 3 pipeline fixtures each for GenderModel2, HairStyleModel4 and EyeColorModel3, one
clear two-face pipeline fixture and the `still/two-faces` entry, each under delegated review, images
in `tombarreras/faces-ml-models` only (009 FR-019 to FR-025, FR-027, research R-6).

**Independent Test** (after Phase 5 records their references): CI `golden-android` and `golden-ios`
pass with at least 3 pipeline fixtures per model, and every new fixture has a delegated-review entry
and `approvedBy: "claude (delegated by tombarreras)"` (quickstart §3).

### Implementation for User Story 2

- [X] T010 [US2] Run `npm run fixtures:select -- --dataset E:\mldata --models GenderModel2,HairStyleModel4,EyeColorModel3` and keep the candidate list and contact sheet in the scratchpad (never in the repo); confirm the selector also proposes `GenderModel2`/`HairStyleModel4` on existing pipeline fixtures where 009 FR-024 says so
- [X] T011 [US2] Choose one two-face photo from the originals folder of one of the three models with the second face visibly smaller (009 A-15, research R-6) and add it to that model's candidates as a pipeline fixture
- [X] T012 [US2] Delegated review: view every candidate image and the contact sheet; reject any with no clear face, a near-equal second face, a visible identifying overlay or an unclear licence field; replace rejects by re-running T010 with the rejected photos excluded
- [X] T013 [US2] Record one delegated-review entry per approved photo in specs/009-foundation-amendments/research.md under "Delegated reviews" (fixture id, origin folder and file, licence field, why chosen, checks done, decision, date 2026-12-xx) and a one-line round summary in specs/010-census-and-post-merge/research.md under "Delegated reviews"
- [X] T014 [US2] Add the new entries to golden/fixtures.manifest.json per `data-model.md` Pipeline fixture.level, Pipeline fixture.models, Pipeline fixture.origin.folder and Pipeline fixture.approvedBy (`"claude (delegated by tombarreras)"` on each new entry; existing entries keep the manifest-level approver), plus the selector's GenderModel2/HairStyleModel4 additions to existing pipeline fixtures; `npm run verify:fast -- --only golden-preflight` must fail only with missing-reference findings for the new outputs (research A-10)
- [X] T015 [US2] Generate the still image with `npm run fixtures:still -- --face character-flaws/pipeline-01 --dataset E:\mldata --two-faces <two-face fixture id>` and confirm `still/50mp` regenerates byte-identical to its published hash
- [X] T016 [US2] Add the `still/two-faces` entry to golden/fixtures.manifest.json per `data-model.md` Still entry `still/two-faces`.level, Still entry `still/two-faces`.sharesFileWith (the two-face pipeline fixture id), Still entry `still/two-faces`.property (`{ faces: 2 }`), Still entry `still/two-faces`.approvedBy and Still entry `still/two-faces`.purpose (004's two-face scenario); its delegated-review entry is added as in T013
- [X] T017 [US2] Delivers 009 T077: publish the new images and the still image with `npm run fixtures:publish` to a new branch of the local clone C:\projects\tombarreras\faces-ml-models, push that branch, open a pull request and merge it (never push to its main); record the PR number and merge commit in specs/009-foundation-amendments/research.md
- [X] T018 [US2] Move `source.commit` in golden/models.lock.json to the faces-ml-models merge commit, run `npm run assets:fetch` and confirm every manifest image hash matches (`golden-inputs` check passes)
- [X] T019 [US2] Confirm `git ls-files` lists no image, `.tflite` or other fixture file (Principle VI, FR-004)
- [X] T020 [US2] Delivers the `still/two-faces` half of 009 T089: confirm `npm run test -- packages/core/src/golden/still.test.ts` and `scripts/fixtures` tests still pass with the new entry and that preflight reports no still-level finding other than the census check that waits for Phase 5
- [X] T021 [US2] Commit the manifest, lock and review records ("010: new pipeline fixtures and still/two-faces"; preflight is red on the branch until the census commit, research A-10) and push (committed locally; push left to the PR stage, A-20)
- [X] T022 [P] [US2] Delivers 009 T081: add a dated (2026-12-xx) amendment note to 001 FR-007 in specs/001-test-ci-foundation/spec.md pointing to the new pipeline fixtures, the per-fixture approver and the still level (009 FR-044)
- [X] T023 [US2] Commit T022 separately from the fixture commit (so the partial path in T031 can revert it on its own), and push (committed locally; push left to the PR stage, A-20)

**Checkpoint**: the manifest that will merge is fixed; recording can start.

---

## Phase 5: User Story 1 (part 2) - Recording round and census switch-on (Priority: P1)

**Goal**: every pipeline reference in all three sets carries a face census, and `CENSUS_RULES_ENABLED`
turns true in the same commit (009 FR-014 to FR-016, FR-026; this spec FR-002, FR-005; research R-1).

**Independent Test**: with the census commit checked out, `npm run verify:fast -- --only
golden-preflight` passes and each quickstart §2 plant fails with its expected text.

### Implementation for User Story 1 (part 2)

- [X] T024 [US1] Delivers 009 T079 (arm64, research A-7): dispatch `gh workflow run record-references.yml --ref 010-census-and-post-merge -f set=arm64`; watch it with the single watcher (polls ≥ 2 minutes apart); retry once on an infrastructure failure (runner lost, emulator boot timeout). If it fails twice or the emulator cannot boot on `ubuntu-24.04-arm`, go to T031 (partial path) instead of T025 to T030 (Done 2026-12-08: the arm64 runner has no KVM (A-33), so the default set was recorded from the maintainer's attached SM-A546U1 with `npm run golden:record`, 009 A-10 option 1; committed in 38c654e and, after T029, 7f12654)
- [X] T025 [US1] Download `references-arm64` (`gh run download <id> -n references-arm64`) into the scratchpad and copy only `golden/references/pipeline/*.json` into the repo (research A-8; model-level files and `golden/models.lock.json` model hashes untouched); confirm every output has `data-model.md` Pipeline reference output.faceCount and Pipeline reference output.faceAreas consistent with `faceFound` (Done 2026-12-08/09: only golden/references/pipeline/*.json kept; model-level files and the lock restored; census consistent, see A-34)
- [X] T026 [US1] Dispatch `record-references.yml` with `-f set=x86_64`, download `references-x86_64` and copy only `golden/references/x86_64/pipeline/*.json`; same census check as T025 (Done 2026-12-09: run 48293881868 after fixes 0cd5839 and 0b32454 and one Maven 429 retry; committed in a7d072a)
- [X] T027 [US1] Dispatch `gh workflow run ci.yml --ref 010-census-and-post-merge` (recording run, never counted, research A-9), download `verify-ios`, run `npm run golden:record-ios -- --results <dir>/golden/ios/results.json --device "<simulator>"` and confirm `golden/references/ios/pipeline/*.json` carry the census as in T025 (Done 2026-12-09: dispatched run 48293888482, results 181/181, iPhone 17 Pro (iOS 26.5); the iOS job hit 45 minutes in e2e-ios after golden-ios; committed in a7d072a)
- [X] T028 [US1] Set `CENSUS_RULES_ENABLED = true` in packages/core/src/golden/preflight.ts (`data-model.md` CENSUS_RULES_ENABLED: one transition `false` → `true`) and run `npm run verify:fast -- --only golden-preflight` and the preflight Jest tests (`packages/core/src/golden/preflight.test.ts`) (Done 2026-12-09: rules on in a7d072a; golden-preflight passes; two golden.test.ts tests now pass censusRules: false explicitly)
- [X] T029 [US1] If T028 reports a new fixture as a near-tie or faceless: re-select it with `npm run fixtures:select -- ... --census <references dir>`, review it (T012/T013 rules), publish by pull request (T017/T018), and repeat T024 to T027 for that fixture's models; if an existing fixture is a near-tie, set `data-model.md` Pipeline fixture.pipelineExcluded with a reason naming the set and the areas only when its model stays at or above `MIN_PIPELINE_FIXTURES`, otherwise select a replacement. Never weaken a rule (spec edge case) (Done 2026-12-09: age/pipeline-01 was a near-tie on iOS (3364/3249 px²) and AgeModel5 sits at its minimum, so it was replaced by age/pipeline-04 (faces-ml-models PR #3, f6756c5; 7f12654) and AgeModel5, GenderModel2 and HairStyleModel4 re-recorded on all three sets; see A-34)
- [X] T030 [US1] Run `npm run golden:drift -- --base origin/main`, then make the census commit with exactly the three pipeline sets, `CENSUS_RULES_ENABLED = true` and any T029 exclusions; the message names the recording run IDs and devices and carries the drift list (contracts/recording-round.md "The census commit"); run `npm run verify:fast` and push. Confirm no earlier pushed commit set the flag to true (Done 2026-12-09: census commit a7d072a with the drift list; verify:fast passes; no earlier commit set the flag)
- [X] T031 [US1] Partial path only (FR-005, research R-1): revert only the fixture changes of T021 on the branch (golden/fixtures.manifest.json and golden/models.lock.json back to their main state; the delegated-review records stay, as research R-1 says) and the T022 001 FR-007 note (it points to fixtures that are not merging); record x86_64 (T026) and iOS (T027) against the 001 manifest, commit those two sets with `CENSUS_RULES_ENABLED` still false and the drift list, push, and report the feature `blocked` with: "Record the arm64 default set: attach the arm64 phone (SM-A546U1) and run `npm run golden:record -- --native <facebreak checkout>` (009 research A-10)". T032 to T035 and US2's CI check then wait (Not needed: superseded on 2026-12-08 when the maintainer attached the phone; the partial-path revert aef68a3 was undone in 0af875e)

### Validation for User Story 1 and User Story 2

- [X] T032 [US1] Delivers 009 T080 (local): on the census commit run `npm run verify:fast -- --only golden-preflight` and `npm run golden:e2e-fixtures`; expect `pass`, every model at or above its pipeline minimum and one clear multi-face fixture on every set (Done 2026-12-16 at 3159361: golden-preflight pass, golden:e2e-fixtures exit 0 with every set; CharacterFlawsModel3 has no fixture above the 0.02 margin on all three sets, which matters to 003 FR-025, not to this gate)
- [X] T033 [US1] Run the quickstart §2 plants on a scratch copy (reverted, never committed): areas `[1000, 970]` fails with the near-tie text naming fixture, set and both areas; `[1000, 800]` passes the near-tie rule; one `gender/pipeline-*` removed fails with the GenderModel2 minimum text; one `faceCount` removed fails with `census-missing`; `approvedBy` removed from a 010 fixture with the manifest-level approver nulled fails with `unapproved-fixture`. Record each as a `data-model.md` Plant record row (area, plant, result, date) under "Planted failures" in specs/009-foundation-amendments/research.md (SC-003) (Done 2026-12-16; the gender plant fails with unknown-fixture, and the minimum text needs GenderModel2 left on 2 fixtures, see the table)
- [X] T034 [US2] Confirm in the census commit's PR run that CI `golden-android` and `golden-ios` pass and their reports list at least 3 pipeline fixtures for GenderModel2, HairStyleModel4 and EyeColorModel3, and that `golden-preflight` lists `still/two-faces` with `faces: 2` met (quickstart §3, SC-002); record the run ID in specs/009-foundation-amendments/research.md (Done 2026-12-15: dispatched run 49587178640 at ec5a0cb, all jobs green; see 009 research "New fixtures in CI")
- [X] T035 [US1] If T034 fails on a golden mismatch, fix the cause (wrong set copied, stale lock) and re-record from the recorders; never hand-edit a reference value or widen the 0.02 tolerance (Principle IV). 2026-12-15: the one mismatch was a pipeline close call, not a wrong set or stale lock; resolved by the amended 001 FR-010 close-call rule (research A-35), no reference touched (Done)

**Checkpoint**: SC-001 and SC-002 hold on the branch.

---

## Phase 6: User Story 3 - Caches and the 16 KB lane measured (Priority: P2)

**Goal**: 009 FR-035, FR-041, FR-042, SC-001 (16 KB plants), SC-005, SC-006 and SC-007 measured and
recorded in specs/009-foundation-amendments/research.md (contracts/ci-validation.md, research R-3,
R-4, R-7).

**Independent Test**: each measurement and planted outcome is in 009 research with a date and run ID;
`npx jest packages/core/src/native/plants.test.ts packages/core/src/verify/ci-metrics.test.ts
scripts/verify/native-16kb-plants.test.ts scripts/ci/run-metrics.test.ts tests/repo/ci-workflow.test.ts`
passes.

### Tests for User Story 3

- [X] T036 [P] [US3] Write failing unit tests in packages/core/src/native/plants.test.ts for `plantAlignment(elfBytes, align)` (every `PT_LOAD` `p_align` set to 4096 in a copy, input bytes untouched, 32-bit or non-ELF input rejected) and for the 64-bit library choice (first `lib/<abi>/*.so` with a 64-bit ABI), using packages/core/src/native/test-data.ts builders
- [X] T037 [P] [US3] Write failing tests in scripts/verify/native-16kb-plants.test.ts with a synthetic APK built in a temp dir: the three plants of contracts/ci-validation.md are made, the check is run with `FACEBREAK_RELEASE_PACKAGE` per copy, `plants.md` has `| plant | expected | status | reason |` rows, exit 1 when a plant is not `fail` with its expected text, copies deleted at the end
- [X] T038 [P] [US3] Add a failing assertion in tests/repo/ci-workflow.test.ts: `ci.yml` has a boolean `workflow_dispatch` input `plants_16kb` defaulting to false, and the `android-build` step running `scripts/verify/native-16kb-plants.ts` has `if: github.event_name == 'workflow_dispatch' && inputs.plants_16kb` and comes after `verify --job android-build`
- [X] T039 [P] [US3] Write failing unit tests in packages/core/src/verify/ci-metrics.test.ts for parsing cache restore lines (`exact` / `prefix` / `miss`), save-step presence, the ccache summary hit rate and job durations from log excerpts in packages/core/src/verify/__fixtures__/ (or inline strings), and for the verdicts: SC-005 per run, SC-007 `n of 10 under 30 minutes` met when n ≥ 9, unreadable runs listed and not counted, filling `data-model.md` Counted run.androidBuild, Counted run.ios, Counted run.iosFlows and Counted run.counted
- [X] T040 [US3] Delivers 009 T045 (after T004): run `gh cache list --limit 100`, compare with the A-14 plan-time snapshot, delete with `gh cache delete` only caches whose ref is not `refs/heads/main` (setup-node npm caches excepted) that the prune left behind, and record a `data-model.md` Cache measurement entry (date, count and total before and after, what the prune deleted, what was deleted by hand) under "Cache cleanup" in specs/009-foundation-amendments/research.md

### Implementation for User Story 3

- [X] T041 [US3] Implement `plantAlignment` and the 64-bit library choice in packages/core/src/native/plants.ts (pure) and export from packages/core/src/native/index.ts; T036 passes
- [X] T042 [US3] Implement scripts/verify/native-16kb-plants.ts (copies of `artifacts/build/android/app-test.apk` in `$RUNNER_TEMP`, ZIP rewrite with `node:zlib`, runs the `native-16kb` check per copy, writes `artifacts/verify/native-16kb/plants.md`, deletes the copies); T037 passes
- [X] T043 [US3] Add the `plants_16kb` input and the dispatch-only step to .github/workflows/ci.yml as in contracts/ci-validation.md (reusing `FACEBREAK_ASSETS_TOKEN` exactly as `android-build` already does; `plants.md` goes into the existing `verify-android-build` artifact); T038 passes and `actionlint`/the workflow repo tests stay green
- [X] T044 [US3] Implement the parsers and verdicts in packages/core/src/verify/ci-metrics.ts (pure), producing `data-model.md` Counted run.androidBuild, Counted run.ios, Counted run.iosFlows and Counted run.counted and export from packages/core/src/verify/index.ts; T039 passes
- [X] T045 [US3] Write failing tests then implement scripts/ci/run-metrics.ts (`--runs <id,…> [--out <file>]`, `gh` only, about 6 requests per run, never polls; prints the SC-005, SC-007 and US4 Markdown tables of contracts/ci-validation.md) with tests in scripts/ci/run-metrics.test.ts using recorded `gh` outputs in scripts/ci/__fixtures__/ and an injected command runner
- [X] T046 [US3] Delivers 009 T040: run `npm run verify:fast`, commit and push T041 to T045, then dispatch `gh workflow run ci.yml --ref 010-census-and-post-merge -f plants_16kb=true`; download `verify-android-build` and confirm `plants.md` shows all three plants `fail` with `segment alignment 4096 < 16384`, `stored compressed in` and `no native libraries found in`; record three Plant record rows (with run ID) under "Planted failures" in specs/009-foundation-amendments/research.md (SC-003). If a plant is not caught, fix the check or the plant script, never the expected text (Done 2026-12-16: run 49825393435, all three plants `fail` with the expected text)

**Checkpoint**: the measurement tooling is in place; SC-005/SC-007 numbers come from the counted runs (Phase 8).

---

## Phase 7: User Story 4 - iOS flows fit in 3 minutes again (Priority: P3)

**Goal**: per-attempt flow timings with a phase breakdown on every run, reductions tried in research
R-5 order, and the FR-007 ceiling decision over the counted runs (contracts/flow-timings.md).

**Independent Test**: any iOS run's `verify-ios` artifact contains `artifacts/e2e/ios/timings.json` with
one entry per attempt, the step summary has the timings line, and every Maestro flow still passes on
both platforms.

### Tests for User Story 4

- [X] T047 [P] [US4] Write failing unit tests in packages/core/src/verify/flow-timings.test.ts for `flowPhases(commands, durationMs)`: `driverMs`, `launchMs`, `coldStartMs` (first wait for id `main-screen`, else first wait for any element), `restMs` never negative, and undefined for empty or malformed metadata; and for `allUnder(timings, limitMs)` (strict `<`), per `data-model.md` Flow attempt timing.phases and Flow attempt timing.durationMs
- [X] T048 [P] [US4] Add failing tests to scripts/verify/e2e/maestro-runner.test.ts: `runFlow` returns one timing per attempt with `data-model.md` Flow attempt timing.attempt, Flow attempt timing.startedAt, Flow attempt timing.durationMs and Flow attempt timing.status (`pass`, `fail`, `timeout` for a harness timeout), and `phases` from `<attemptDir>/commands-*.json` when present, omitted when absent or unreadable (research A-12)
- [X] T049 [P] [US4] Add failing tests to scripts/verify/checks/e2e-device.test.ts: `createE2eCheck` writes `artifacts/e2e/<dir>/timings.json` as `{ platform, limitMs, flows: [{ flow, attempts }] }` (contracts/flow-timings.md)
- [X] T050 [P] [US4] Add failing tests to scripts/ci/step-summary.test.ts for the line `iOS flows: N flows, M attempts, longest X min Y s, all under 3 min: yes|no` (and the Android equivalent) from a `timings.json`, and no line when the file is absent

### Implementation for User Story 4

- [X] T051 [US4] Implement `flowPhases` (filling `data-model.md` Flow attempt timing.phases: `driverMs`, `launchMs`, `coldStartMs`, `restMs`) and `allUnder` (over Flow attempt timing.durationMs, strict `<`) in packages/core/src/verify/flow-timings.ts (pure) and export from packages/core/src/verify/index.ts; T047 passes
- [X] T052 [US4] Record per-attempt timings in scripts/verify/e2e/maestro-runner.ts as `data-model.md` Flow attempt timing.attempt, Flow attempt timing.startedAt, Flow attempt timing.durationMs, Flow attempt timing.status and Flow attempt timing.phases (no change to `FLOW_TIMEOUT_MS`, `IOS_FLOW_TIMEOUT_MS` or retry behaviour); T048 passes
- [X] T053 [US4] Write `timings.json` from scripts/verify/checks/e2e-device.ts in the `data-model.md` Flow attempt timing container shape `{ platform, limitMs, flows }`; T049 passes
- [X] T054 [US4] Add the timings line to scripts/ci/step-summary.ts; T050 passes
- [X] T055 [US4] Run `npm run verify:fast`, commit and push T051 to T054; from the next PR run download `verify-ios` and `verify-android`, confirm `timings.json` and the summary line, check the `commands-*.json` format against research A-12 (record any difference as an Assumption in specs/010-census-and-post-merge/research.md), and record the baseline per-attempt timings and phases under "iOS flow timings" in specs/009-foundation-amendments/research.md (Done 2026-12-16 from run 49587178640; phases were missing because Maestro 2.12.1 names the file commands.json, fixed and recorded as A-36)

### Reductions (iOS only, in research R-5 order; each kept only if the next run shows it helps)

- [X] T056 [US4] Option a: add a step logging `maestro test --help` once in the iOS job of .github/workflows/ci.yml (or in scripts/verify/device/ios-drivers.ts) and read it from the T055 run; if an option skips reinstalling the XCTest driver, first add a failing test in scripts/verify/e2e/maestro-runner.test.ts that the option is passed on iOS for every flow after the first and never on Android, then implement it in scripts/verify/e2e/maestro-runner.ts. If no such option exists, record that and skip (Done 2026-12-16: `--[no-]reinstall-driver` exists; passed on iOS for every flow after the first, test in scripts/verify/checks/e2e-device.test.ts where the flow loop lives)
- [X] T057 [US4] Option b: add a failing test in scripts/verify/device/ios.test.ts that the iOS E2E driver's `prepare` launches and terminates the app once with `xcrun simctl launch`/`terminate` after install, then implement it in scripts/verify/device/ios.ts (or ios-drivers.ts) (Done 2026-12-16: IosSimulator.warmUp, called from the iOS E2E driver prepare)
- [X] T058 [US4] Push a and b, measure one PR run, and compare per-attempt timings and phases with the T055 baseline; revert any option that did not reduce attempt time (with its test), and record before/after numbers and the decision in specs/009-foundation-amendments/research.md (Done 2026-12-16: run 49858430327, e2e flow time 334.5 s to 297.9 s, both kept; 009 research "iOS flow timings")
- [X] T059 [US4] Option c, only if every iOS attempt is not yet under 3 minutes and the T055/T058 phases show `launchApp` with `clearState` reinstalling: first add failing tests in tests/repo/e2e-flows.test.ts (every flow clears state before its first launch on Android through a `clearState` step under `runFlow: when: platform: Android`) and in scripts/verify/device/ios.test.ts (the harness clears the app's data container `Documents`, `Library` and `tmp` via `xcrun simctl get_app_container <udid> <bundle id> data` before each attempt); then change e2e/flows/*.yaml and scripts/verify/device/ios.ts accordingly, keeping every flow's waits and assertions unchanged; Maestro flows must pass on the Android emulators and the iOS simulator; measure and keep or revert as in T058 (Skipped 2026-12-16: every iOS attempt was already under 3 minutes)
- [X] T060 [US4] Option d: if `coldStartMs` is still above 30 s, read the per-attempt device log for that window, record the slow step and its cause in specs/009-foundation-amendments/research.md; fix only a real defect (work at startup that 001's spec does not need), with a Jest test for the changed code and the Maestro flows passing on both platforms; never change what a flow checks (Skipped 2026-12-16: coldStartMs at most 30 s)
- [X] T061 [US4] Record each reduction tried, its before/after timings and the decision under "iOS flow timings" in specs/009-foundation-amendments/research.md; reductions are final before the counted runs start (research A-13) (Done 2026-12-16)

**Checkpoint**: the final code is pushed; the 10-run window can start.

---

## Phase 8: Counted runs and decisions (US3, US4)

**Purpose**: 10 consecutive full PR runs on the final code (FR-006, research A-2, A-13), then the
SC-007 and FR-007 decisions. Any later change to the iOS job or flows restarts the count.

- [X] T062 [US3] After T004 and all of Phases 5 to 7, mark the pull request ready for review (`gh pr ready`) and start the window: record each full CI run (push or `gh run rerun <id>` of the whole workflow, never `--failed`) with `data-model.md` Counted run.runId, Counted run.date, Counted run.headSha and Counted run.event in specs/009-foundation-amendments/research.md; cancelled or recording runs get Counted run.counted false with a note. One watcher, polls ≥ 2 minutes apart (Done 2026-12-16: PR #7 ready; runs listed in 009 research "Counted runs")
- [X] T063 [US3] Continue T062 until 10 counted runs exist; a red run still counts (failures included) but its cause is investigated and fixed only if it is a defect, which restarts the window if it touches the iOS job or flows (Done 2026-12-17: 10 counted runs, 49873503840 to 49937538983; defects fixed on the way: A-44, A-45, A-46 (Android harness and metrics only))
- [X] T064 [US3] Run `node scripts/ci/run-metrics.ts --runs <10 ids> --out <scratchpad file>` once and paste the SC-005, SC-007 and US4 tables into specs/009-foundation-amendments/research.md under "Cache measurements", "iOS cache" and "iOS flow timings" (Done 2026-12-17: tables in 009 research "Counted-run metrics" (with the A-47 fix))
- [X] T065 [US3] SC-005 verdict: every counted run's `android-build` shows a Gradle and ccache restore hit or prefix match from main and no save step; record the verdict (if not met, record why and the run IDs) (Done: SC-005 met, 10 of 10)
- [X] T066 [US3] FR-042: dispatch `gh workflow run ci.yml --ref 010-census-and-post-merge -f ios_cache=skip` on the head commit; compare `artifacts/golden/ios/report.json` and the e2e results with a warm counted run of the same commit; record both run IDs and "identical" or the differences under "iOS cache" (Done 2026-12-17: 009 research "iOS cache comparison"; golden-ios identical, e2e not compared because both runs timed out in e2e-ios)
- [X] T067 [US3] SC-007 verdict (amended 2026-12-16, research A-40): met when at least 80% of the counted iOS jobs that got a macOS runner finished within the 45-minute limit (`sc007Verdict` in packages/core/src/verify/ci-metrics.ts); a job with no runner is listed and not counted. If not met, record the cause per run; no plan B and no second set of runs (Done 2026-12-17: not met, 4 of 7 iOS jobs with a runner within 45 minutes; causes recorded)
- [X] T068 [US4] FR-007 ceiling decision from the US4 table of the 10 counted runs: if every iOS attempt over those runs has `durationMs < 180000`, change `IOS_FLOW_TIMEOUT_MS` to `3 * 60_000` in scripts/verify/e2e/maestro-runner.ts and update the test in scripts/verify/e2e/maestro-runner.test.ts that pins the iOS ceiling; otherwise leave both at `6 * 60_000`. Android's `FLOW_TIMEOUT_MS` and the flows' in-flow waits do not change (Done: stays 6 minutes, attempts up to 231 s)
- [X] T069 [US4] Add a dated (2026-12-xx) note to 001 FR-016 in specs/001-test-ci-foundation/spec.md: iOS ceiling back to 3 minutes citing the counted runs, or stays 6 minutes with the longest attempt and its main phase (contracts/flow-timings.md "Ceiling decision"; SC-005) (Done 2026-12-17)
- [X] T070 [US4] If T068 tightened the ceiling, push it and confirm the next PR run passes every flow on both platforms (the tightening touches the harness only; it is the decision itself, so it does not restart the window) (Not applicable: the ceiling was not tightened)
- [X] T071 [US3] SC-006: on or after 2026-12-08 run `gh cache list --limit 100` and record a Cache measurement entry with the total and verdict (≤ 8 GB); if the feature is otherwise done before that date, record `pending until 2026-12-08` instead (research A-4) and do not wait (Done 2026-12-17: SC-006 met, 3.08 GiB in 5 caches, all on main)
- [X] T072 [US3] Delivers 009 T046: confirm SC-005 and SC-006 records from T065 and T071 are complete in specs/009-foundation-amendments/research.md (Done 2026-12-17)
- [X] T073 [US3] Delivers 009 T053 (warm cache part): confirm the counted runs' iOS logs show the cache restore and the hit-rate summary line, referenced from the SC-007 table (Done 2026-12-17: ios-pods restored; iOS ccache 0 hits in every run and no ccache key on main)
- [X] T074 [US3] Delivers 009 T053 (comparison part): confirm T066's record is complete (Done 2026-12-17: complete, golden part only, see T066)
- [X] T075 [US3] If SC-007 is met on the first set of 10 counted runs (research A-15): add the dated 009 A-2 amendment note to 001 SC-003 in specs/001-test-ci-foundation/spec.md (Not applicable: SC-007 amended 2026-12-16 drops the 30-minute target, so 001 SC-003 is not changed back; its own dated note says iOS keeps 45 minutes, research A-40)
- [X] T076 [US3] Delivers 009 T054: if SC-007 is met on the first set (as in T075), update the iOS `timeout-minutes: 45` comment in .github/workflows/ci.yml to cite the 001 SC-003 note (tests/repo/ci-workflow.test.ts stays green); if not met, leave both unchanged and record the reason in specs/009-foundation-amendments/research.md (spec edge case) (Done 2026-12-16: the `timeout-minutes: 45` comment stays; the reason is recorded in 010 research A-40)

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T077 [P] Update specs/009-foundation-amendments/tasks.md: each moved task (T040, T045, T046, T053, T054, T077, T079, T080, T081, T089, T094) gets a pointer to its 010 outcome (task ID here and the record in 009 research) (Done 2026-12-17: every moved task points to its 010 outcome and record)
- [X] T078 [P] Update specs/010-census-and-post-merge/research.md: summary of each delegated-review round, any new Assumption from implementation, and the "Runs" section (recording, plants, `ios_cache=skip` and counted run IDs) (Done 2026-12-17: one review round; A-17 to A-48; the Runs section lists the recording, plants, counted and ios_cache=skip runs)
- [X] T079 Confirm Principle VI: `git ls-files` shows no image, `.tflite`, APK or credential; `npm run verify:fast` `secrets` passes in CI
- [X] T080 Confirm FR-002 on the branch history: `git log -S "CENSUS_RULES_ENABLED = true" -- packages/core/src/golden/preflight.ts` names only the census commit, and that commit contains all three census-bearing sets (Done 2026-12-16: only a7d072a; it carries the x86_64 and iOS sets and the default-set changes of that round, while the first default (arm64) set went in at 38c654e with the flag still false, research A-34 item 2)
- [X] T081 Run `npm run verify:fast` and confirm all checks pass in under 2 minutes locally (Done 2026-12-16: every check passes in 49 s locally; secrets is not-run locally without gitleaks and runs in CI)
- [X] T082 Delivers 009 T094 (CI sections): walk 009 quickstart §3, §4, §6 and §7 and this feature's quickstart.md §1 to §8, confirm every planted failure in 009 SC-001 is recorded under "Planted failures" with zero missed, and record each section with its run ID and outcome under "CI validation" in specs/009-foundation-amendments/research.md (Done 2026-12-17: 009 research "CI validation (010 T082)")
- [X] T083 Commit the records and notes and push; confirm the final PR run is green on every gate job (Done 2026-12-17: run 50078756056 on 4029f71, gate green with an iOS no-runner warning under 001 FR-020; merged as PR #7, 8292ea4)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)** → **Foundational (Phase 2)**: T003 (draft PR) and T004 (main's post-merge run) precede any CI measurement.
- **Phase 3 (US1 drift)**, **Phase 6 tests and tooling (T036–T039, T041–T045)** and **Phase 7 tests and timing tooling (T047–T054)** are local and can run in parallel after Phase 2.
- **Phase 4 (US2 fixtures)** precedes **Phase 5 (recording)**: the references are recorded against the manifest that merges (research R-1, A-7).
- **Phase 5** needs Phase 3 (drift list for the census commit) and Phase 4.
- **T040** (cache cleanup) needs T004. **T046** (APK plants) needs T041–T043.
- **Phase 7 reductions (T056–T061)** need T055's baseline.
- **Phase 8** needs Phases 5, 6 and 7 complete (final code pushed, research A-13).
- **Phase 9** needs everything; T071 may record SC-006 as pending.

### User Story Dependencies

- **US1** depends on US2's Phase 4 for the manifest (the census commit carries the new fixtures' references, FR-002, FR-005).
- **US2** is verified only after US1's census commit (T034).
- **US3** tooling is independent; its measurements use the counted runs shared with US4.
- **US4** is independent of US1–US3 until the counted runs.

### Within Each Story

- Tests are written first and fail; implementation makes them pass; `npm run verify:fast` before each push.
- CI dispatches run one at a time (shared `ci-<ref>` concurrency group) with one watcher.

### Parallel Opportunities

- T005 and T006; T036, T037, T038, T039; T047, T048, T049, T050 (different files).
- Phase 3, Phase 6 tooling and Phase 7 tooling in parallel with Phase 4 (fixture selection is local).
- T022 alongside T017–T021; T077 and T078.

---

## Parallel Example: User Story 4

```text
Task: "Failing tests for flowPhases and allUnder in packages/core/src/verify/flow-timings.test.ts"
Task: "Failing runFlow timing tests in scripts/verify/e2e/maestro-runner.test.ts"
Task: "Failing timings.json tests in scripts/verify/checks/e2e-device.test.ts"
Task: "Failing summary-line tests in scripts/ci/step-summary.test.ts"
```

## Parallel Example: User Story 3

```text
Task: "Failing plantAlignment tests in packages/core/src/native/plants.test.ts"
Task: "Failing plant script tests in scripts/verify/native-16kb-plants.test.ts"
Task: "Failing plants_16kb assertion in tests/repo/ci-workflow.test.ts"
Task: "Failing ci-metrics tests in packages/core/src/verify/ci-metrics.test.ts"
```

---

## Implementation Strategy

### MVP (US1 + US2: census on, new fixtures covered)

1. Phases 1 and 2.
2. Phase 3 (drift), Phase 4 (fixtures), Phase 5 (recording round and census commit).
3. **Validate**: quickstart §2 and §3. SC-001 and SC-002 hold. If arm64 is blocked, T031's partial path
   applies and the feature reports `blocked` with the 009 A-10 maintainer action.

### Incremental Delivery

1. Build the US3 and US4 tooling while fixtures are reviewed (local work).
2. Run the APK plants (T046) and the cache cleanup check (T040) as soon as their prerequisites hold.
3. Measure and reduce iOS overhead (T055–T061).
4. Run the 10 counted runs once, collect every metric from them (Phase 8), then decide SC-007 and the
   iOS ceiling.
5. Records, notes and the quickstart walk (Phase 9).

---

## Notes

- Plants are made in scratch copies and reverted; none is committed.
- No fixture image, model file, APK or credential is ever committed; faces-ml-models changes only by a
  merged pull request.
- Never weaken a preflight rule, the 0.02 tolerance, or a flow's own waits to make something pass.
- Dates written `2026-12-xx` are filled with the actual date when the task runs.

---

## Phase 10: Convergence

- [X] T084 [US1] (Done 2026-12-09 by the census commit a7d072a; preflight passes, T032) Make the still-failing `golden-preflight` check pass: it reports 9 `stale-reference` errors because golden/references/pipeline/{EyeColorModel3,GenderModel2,HairStyleModel4}.json are missing in the default (arm64), x86_64 and iOS sets. Produce them only from the recorders in the recording round (T024 to T027, then the census commit T030 with `CENSUS_RULES_ENABLED = true` in packages/core/src/golden/preflight.ts), never by hand-writing references or weakening the check; if arm64 cannot be recorded, follow the T031 partial path (revert the new fixtures so preflight is green with the rules off) and report blocked with the 009 A-10 maintainer action per SC-001, FR-002, FR-005 (partial) (Pending, implement iteration 2, 2026-12-01: no device on this host (no adb) and the branch is not on GitHub yet, so neither recorder can run here; waits for the PR stage push and the recording round, research A-23)

---

## Phase 11: Convergence

- [X] T085 [US1] (Done 2026-12-09 by the census commit a7d072a; preflight passes, T032) Make the still-failing `golden-preflight` check pass (converge iteration 2, 2026-12-01: still the same 9 `stale-reference` findings for golden/references/{,x86_64/,ios/}pipeline/{EyeColorModel3,GenderModel2,HairStyleModel4}.json; all local tooling of Phases 3, 6 and 7 is present, so this is the only code-level gap). Once the PR stage has pushed the branch, run the recording round T024 to T027 from the recorders and make the census commit T030 (`CENSUS_RULES_ENABLED = true` in packages/core/src/golden/preflight.ts in the same commit as all three census-bearing sets), then confirm `npm run verify:fast -- --only golden-preflight` passes (T032); never hand-write references or weaken the check; if the arm64 recording fails twice, take the T031 partial path and report blocked with the 009 A-10 maintainer action. Completing this also completes T084 per SC-001, FR-002, FR-005 (partial)

---

## Phase 12: Convergence

- [X] T086 [US1] (Done 2026-12-09 by the census commit a7d072a; preflight passes, T032) Make the still-failing `golden-preflight` check pass (converge iteration 3, 2026-12-01, HEAD db2accc: unchanged 9 `stale-reference` findings for golden/references/{,x86_64/,ios/}pipeline/{EyeColorModel3,GenderModel2,HairStyleModel4}.json; the branch is still not on GitHub and no code changed since iteration 2, so all local tooling of Phases 3, 6 and 7 remains in place and this is the only code-level gap). After the PR stage pushes the branch, run the recording round T024 to T027 from the recorders only, then make the census commit T030 with `CENSUS_RULES_ENABLED = true` in packages/core/src/golden/preflight.ts in the same commit as all three census-bearing sets, and confirm `npm run verify:fast -- --only golden-preflight` passes (T032); never hand-write references or weaken the check; if the arm64 recording fails twice, take the T031 partial path and report blocked with the 009 A-10 maintainer action. Completing this also completes T084 and T085 per SC-001, FR-002, FR-005 (partial)

## Phase 13: Convergence

- [X] T087 [US1] (Done 2026-12-09 by the census commit a7d072a; preflight passes, T032) Make the still-failing `golden-preflight` check pass (converge iteration 4, 2026-12-01, HEAD 74755b5: unchanged 9 `stale-reference` findings for golden/references/{,x86_64/,ios/}pipeline/{EyeColorModel3,GenderModel2,HairStyleModel4}.json; no code changed since iteration 3 (only research A-28 to A-31), the branch is still not on GitHub and no device is attached, so all local tooling of Phases 3, 6 and 7 remains in place and this is the only code-level gap). After the PR stage pushes the branch, run the recording round T024 to T027 from the recorders only, then make the census commit T030 with `CENSUS_RULES_ENABLED = true` in packages/core/src/golden/preflight.ts in the same commit as all three census-bearing sets, and confirm `npm run verify:fast -- --only golden-preflight` passes (T032); never hand-write references or weaken the check; if the arm64 recording fails twice, take the T031 partial path and report blocked with the 009 A-10 maintainer action. Completing this also completes T084 to T086 per SC-001, FR-002, FR-005 (partial)
