# Research: Face census, new pipeline fixtures and post-merge validation

This file records the decisions behind [plan.md](plan.md). Decisions (R-n) state what was chosen, why,
and what else was considered. Assumptions (A-n) are choices the agent made without a human, as the
constitution's Autopilot rule requires. A-1 to A-4 come from the clarify stage; A-5 onwards from the plan
stage (2026-12-01).

Measurements, planted outcomes and fixture reviews for the 009 requirements this feature delivers are
recorded in `specs/009-foundation-amendments/research.md`, as this spec's US3 asks, so 009's records stay
in one place. This file holds only the decisions and the delegated reviews specific to 010.

## Assumptions

Recorded by the unattended clarify stage on 2026-12-01 (constitution, Autopilot). Each is also encoded in
spec.md under Clarifications, Session 2026-12-01.

- **A-1 Partial recording when arm64 is blocked**: if the arm64 emulator cannot record the default set in
  CI and no phone is attached, the x86_64 and iOS census re-recordings may still be committed with
  `CENSUS_RULES_ENABLED = false`, because census fields are additive and preflight ignores them while the
  rules are off. The new fixtures need references in every set, so they and the switch-on wait for arm64.
  Source: 009 research A-10 and A-26, spec FR-002.
- **A-2 Which runs count as "10 consecutive pull request runs"**: full CI workflow runs on this feature's
  own pull request after main's warm caches exist, including whole-workflow re-runs, each recorded with
  run ID and date. A dedicated stream of separate pull requests is not needed, and runners cost nothing
  for this public repository (009 research).
- **A-3 US4 is measured, not mandated to succeed**: the merge needs the investigation and 10-run timings;
  001 FR-016's iOS ceiling returns to 3 minutes only if every attempt is under 3 minutes.
- **A-4 SC-006 due date**: 009 merged on 2026-12-01 (merge commit 1dfa5e8), so SC-006 is due on or after
  2026-12-08. Before then it is recorded as pending with that date.

Plan-stage assumptions (2026-12-01):

- **A-5 State of main at plan time**: 009 is merged (1dfa5e8). On main: `record-references.yml`
  (inputs `set: x86_64 | arm64`, `native_ref`), `CENSUS_RULES_ENABLED = false` in
  `packages/core/src/golden/preflight.ts`, the census writers (Kotlin recorder, golden runner,
  `record.ts`, `record-from-results.ts`), `select.ts --models/--census`, `fixtures:still`, the main-only
  cache saves and prune step, iOS warm mode and the `ios_cache: skip` dispatch input. The manifest holds
  70 model, 29 pipeline and 1 still fixture (`still/50mp`); no committed pipeline reference has a census
  (`grep -c faceCount` is 0 in every pipeline file). Main's first run after the merge (46678829077) was
  still running at plan time; it is the run that saves the warm caches and runs the first prune.
- **A-6 Dispatching on the feature branch**: GitHub requires a `workflow_dispatch` workflow to exist on the
  default branch, but then runs the file from the ref passed with `--ref`. So
  `gh workflow run record-references.yml --ref 010-census-and-post-merge -f set=…` records against this
  branch's manifest and fixtures, and `gh workflow run ci.yml --ref 010-census-and-post-merge` uses this
  branch's `ci.yml`, including inputs added on the branch. Nothing needs to land on main first.
- **A-7 arm64 is recorded first**: the arm64 recording is the only step that can be blocked (009 A-10), and
  its outcome decides which manifest the other two sets are recorded against (R-1). Recording it first
  avoids recording x86_64 and iOS twice.
- **A-8 Model-level references are not re-recorded**: the census is a pipeline-level field (009
  contracts/golden-amendments.md), and 001's model-level default set was recorded on the maintainer's
  arm64 phone, the closest thing to the native app's users. The arm64 workflow artifact also contains
  model-level files and `golden/models.lock.json`; only `golden/references/pipeline/` is taken from it.
  The model files and the lock's model hashes do not change in this feature, so the pipeline references
  and the lock stay consistent (preflight's `stale-reference` rule checks this).
- **A-9 The iOS set is recorded from a dispatched CI run on the branch**: `record-from-results.ts` needs a
  `verify-ios` artifact whose `results.json` covers every manifest fixture. The iOS job runs on
  `workflow_dispatch` and does not need `android-build`, and with `--job ios` `golden-preflight` is
  treated as satisfied (009 A-22), so a dispatched run produces results for the new fixtures even though
  their iOS references do not exist yet. That run's `golden-ios` verdict is expected to fail on the
  fixtures without references; it is a recording run and is never counted toward FR-006's 10 runs.
- **A-10 Intermediate branch commits may be red**: between adding the new fixtures to the manifest and
  committing their references, preflight fails on the branch (missing references). FR-002 is about main;
  main receives the branch only through the pull request merge, after the gate is green on the head
  commit, so main never sees the intermediate state. The switch-on is still made in the same commit as
  the census-bearing references, as FR-002 says.
- **A-11 The 16 KB APK plants run in CI**: the dev machine cannot build Android, and the CI APK artifact
  is encrypted with the `FACEBREAK_ASSETS_TOKEN` secret, which only CI holds (001 A-51). Asking the
  maintainer for it is not needed: a manual-only `ci.yml` input runs the plants on a copy of the APK in
  `android-build` (R-3). Pull request and push runs never run them.
- **A-12 Maestro's command metadata**: with `--test-output-dir`, Maestro 2.x writes a
  `commands-*.json` file per flow with each command's status, start timestamp and duration. The timing
  breakdown (R-5) reads it when present and falls back to the attempt's wall-clock duration alone when it
  is absent or unreadable, so a format change loses detail, never the measurement. The first CI artifact
  confirms the format; any difference is recorded here.
- **A-13 Where the 10 counted runs come from**: they are runs on this feature's pull request after the
  final code (timings, iOS reductions, references) is pushed, so they measure what merges. Consecutive
  means every full run in that window counts, failures included; a run cancelled by a newer push is not a
  full run and is skipped with a note. Re-runs use `gh run rerun <id>` (whole workflow), never
  `--failed`, so each counted run has all jobs.
- **A-14 One cleanup check, not a second cleanup**: 009 A-24 makes every main run delete caches whose ref
  is not `refs/heads/main` (setup-node npm caches excepted). FR-035's one-off cleanup is therefore first
  checked against `gh cache list` after main's first post-merge run; only caches that run left behind
  are deleted with `gh cache delete`. The record states what was deleted by the prune step and what by
  hand, with total sizes before and after. Snapshot at plan time (before main's first prune): 20 caches
  listed, including 9 per-run `ccache-Linux-<run id>` keys (about 186 MiB each), 3 `gradle-Linux-…`
  (2.02 GiB each) and 2 `pods-macOS-…` (425 MiB each), most of them from feature branches.

Analysis-stage assumptions (2026-12-01):

- **A-15 001 SC-003 after plan B**: the spec edge case says that when SC-007 is not met after 10 warm
  runs, plan B is applied and 001 SC-003 keeps 45 minutes for iOS. So SC-003 is amended back to 30
  minutes only when the first set of 10 counted runs meets SC-007. If plan B is applied, its second set
  of 10 runs is measured and recorded (and, because plan B changes the iOS job, it is the set the FR-007
  iOS ceiling decision uses), but it does not change 001 SC-003. A later feature may revisit SC-003 with
  the plan B numbers.
- **A-16 Partial path keeps the review records**: in the partial path (FR-005) only the manifest and lock
  changes and the 001 FR-007 note are reverted; the delegated-review records stay, as R-1 says. The
  FR-007 note is therefore committed on its own (T023).

## Decisions

### R-1 Recording round: order, branches and the partial path

- **Decision**: the round runs in this order on the feature branch:
  1. **Select** (local, `E:\mldata`): `npm run fixtures:select -- --dataset E:\mldata --models
     GenderModel2,HairStyleModel4,EyeColorModel3`, plus one two-face photo (009 A-15) as a pipeline
     fixture. Delegated review per photo (R-6). Publish the images to a `faces-ml-models` branch, merge
     that by pull request, move `golden/models.lock.json` `source.commit` to the merge commit, add the
     `still/two-faces` entry (`sharesFileWith` the multi-face fixture, `property: { faces: 2 }`).
     Commit and push (manifest only; preflight is red on the branch, A-10).
  2. **arm64** first (A-7): `gh workflow run record-references.yml --ref <branch> -f set=arm64`. One
     retry on an infrastructure failure (runner lost, emulator boot timeout). Download
     `references-arm64` and take only `golden/references/pipeline/` (A-8).
  3. **x86_64**: same with `-f set=x86_64`; take `golden/references/x86_64/pipeline/`.
  4. **iOS**: `gh workflow run ci.yml --ref <branch>`; download `verify-ios`; `npm run golden:record-ios
     -- --results <dir>/golden/ios/results.json --device "<simulator>"` (A-9).
  5. **Check**: `npm run verify:fast -- --only golden-preflight` with `CENSUS_RULES_ENABLED = true`.
     A near-tie or faceless new fixture is re-selected with `--census <references dir>` and steps 2 to 4
     repeat for that fixture's set of models (spec edge case; the rule is never weakened). An existing
     fixture that turns out to be a near-tie gets `pipelineExcluded: { reason }`, with the reason naming
     the set and the areas, provided its model stays at or above its minimum; otherwise a replacement is
     selected.
  6. **Commit** the three sets and `CENSUS_RULES_ENABLED = true` together (FR-002), with the drift report
     (R-2) in the commit message.
- **Partial path (FR-005)**: if step 2 fails twice, or the emulator cannot boot on `ubuntu-24.04-arm`,
  the arm64 step is reported blocked with 009 A-10's maintainer action ("attach the arm64 phone and run
  `npm run golden:record -- --native <facebreak checkout>`"). The manifest commit from step 1 is
  reverted on the branch (the images stay in `faces-ml-models`; the delegated reviews stay recorded),
  steps 3 and 4 run against the 001 manifest, and the x86_64 and iOS census re-recordings are committed
  with `CENSUS_RULES_ENABLED` still false. The new fixtures, the arm64 re-recording, the switch-on, US2
  and SC-001/SC-002 then wait, and the feature reports status `blocked` with that one blocker.
- **Rationale**: recording against the exact manifest that merges avoids hand-editing references
  (009 FR-023); arm64 first avoids recording the other sets twice; reverting rather than filtering keeps
  every reference a recorder output.
- **Alternatives**: recording on main after a manifest-only merge (would put fixtures without references
  on main, failing preflight); filtering new-fixture outputs out of recorded files in the partial path
  (a hand edit).

### R-2 Calling out moved values: a reference drift report

- **Decision**: a pure core function `referenceDrift(before, after, tolerance)` compares two reference
  files output by output and lists every score that moved by more than the tolerance (0.02), every top
  label that changed, every `faceFound` that flipped and every input hash that changed, plus outputs
  added or removed. A CLI `npm run golden:drift -- --base <git ref>` runs it over every reference file
  that differs from the base and prints a Markdown list. The recording commit's message carries that
  list (or "no value moved by more than 0.02"), as Principle IV and the spec's first edge case require.
- **Rationale**: the arm64 set moves from a phone to an emulator (A-8, 009 A-10) and the recorders now
  write census fields, so a large diff is expected; a mechanical list is the only reliable way to call
  out every moved value. Pure function, so it is unit-tested under Node (Principle II).
- **Alternatives**: reading `git diff` by hand (hundreds of lines, easy to miss a value); storing the
  previous values next to the new ones (duplicated data).

### R-3 16 KB plants on the real APK (T040)

- **Decision**: `ci.yml` gains a `workflow_dispatch` boolean input `plants_16kb` (default false). When
  true, `android-build` runs `node scripts/verify/native-16kb-plants.ts` after `native-16kb`. The script
  makes three copies of `artifacts/build/android/app-test.apk` in `$RUNNER_TEMP`: one library's
  `PT_LOAD` `p_align` patched to 4096; the same library re-zipped DEFLATED; all `lib/` entries removed.
  For each copy it runs the `native-16kb` check with `FACEBREAK_RELEASE_PACKAGE` pointing at the copy,
  and expects `fail` with the quickstart §3 text. It writes `artifacts/verify/native-16kb/plants.md`
  (plant, expected text, actual status and reason) and exits non-zero if any plant is not caught. The
  copies are deleted at the end. The planting itself (byte patch, entry selection) is pure and lives in
  `packages/core/src/native/plants.ts` with unit tests; ZIP writing uses `node:zlib` in the script.
- **Rationale**: the dev machine cannot obtain a plaintext APK (A-11); dispatch-only keeps the gate's
  pull request runs unchanged; checking the expected text makes the plant self-verifying.
- **Alternatives**: running the plants on every run (adds to every gate run for no new coverage, since
  unit tests already plant synthetically); asking the maintainer for the passphrase (a credential).

### R-4 Cache validation (US3)

- **Decision**:
  - **Cleanup (T045, FR-035)**: per A-14, after main's first post-merge run.
  - **SC-005**: from each counted run, the `android-build` restore lines: Gradle and ccache each report an
    exact hit or a restore-key match from main, and no save step runs. Collected by
    `scripts/ci/run-metrics.ts` (R-7).
  - **SC-006**: `gh cache list --limit 100` on or after 2026-12-08 (A-4); total of all caches ≤ 8 GB.
    Recorded as pending with that date if the feature is otherwise done earlier.
  - **SC-007 and FR-042 (T053)**: iOS job duration and ccache hit rate (the step summary line 009 added)
    over the 10 counted runs; one `gh workflow run ci.yml --ref <branch> -f ios_cache=skip` on the head
    commit, comparing `artifacts/golden/ios/report.json` and the e2e results with a warm run of the
    same commit. If fewer than 9 of 10 warm runs finish under 30 minutes, apply 009 R-9 plan B
    (DerivedData cache under the same key, prebuild without `--clean`), measure again over 10 runs and
    record both sets of numbers.
  - **T054**: 001 SC-003 gets the 009 A-2 amendment note and the iOS `timeout-minutes: 45` comment in
    `ci.yml` cites it only if SC-007 is met; otherwise both stay and the reason is recorded (spec edge
    case).
- **Rationale**: uses only the measurement points 009 built; nothing new on the gate's path.

### R-5 iOS flow overhead (US4)

- **Decision**:
  1. **Measure** (always): `runFlow` records each attempt's start time and wall-clock duration, and,
     from Maestro's command metadata (A-12), a breakdown: time before the first command (driver
     start-up), `launchApp` (includes `clearState`), the first wait for `main-screen` (cold start) and the
     rest. `createE2eCheck` writes them to `artifacts/e2e/<dir>/timings.json` and the step summary gets
     one line: attempts, longest attempt, and whether every attempt was under 3 minutes. The pure
     parsing and verdict live in `packages/core/src/verify/flow-timings.ts`.
  2. **Try, in this order, keeping each change only if the next run shows it helps**:
     a. **Keep the XCTest driver between flows**: if `maestro test --help` (logged once in the iOS job)
        lists an option that skips reinstalling the driver, pass it on iOS for every flow after the
        first. This touches only the harness.
     b. **Pay the first-launch cost once**: in the iOS E2E driver's `prepare`, launch and terminate the
        app once with `xcrun simctl launch` / `terminate` after install, so dyld and signature
        verification of a fresh install happen outside flow attempts.
     c. **Clear state without a reinstall on iOS**: if `launchApp`'s `clearState` is shown to reinstall
        on iOS, the harness clears the app's data container (`xcrun simctl get_app_container <udid>
        <bundle id> data`, contents of `Documents`, `Library` and `tmp`) before each attempt, and the
        flows run `clearState` inside a `runFlow` with `when: platform: Android`. The flows keep the same
        guarantee (each flow starts from cleared app data on both platforms), and
        `tests/repo/e2e-flows.test.ts` gains an assertion of that guarantee (today no repository test
        checks `clearState`). This option is taken only if a and b do not reach 3 minutes.
     d. **Cold start**: if the breakdown shows the wait for `main-screen` itself above 30 s after a and b,
        the device log for that window (already captured per attempt) is read to find the slow step,
        and the cause is recorded. A fix is made only where it is a real defect (for example work done at
        startup that 001's spec does not need), never by changing what the flow checks.
  3. **Decide (FR-007)**: over the 10 counted runs, if every iOS attempt is under 3 minutes,
     `IOS_FLOW_TIMEOUT_MS` returns to `3 * 60_000` (so `flowTimeoutMs` is the same on both platforms),
     and 001 FR-016 gets a dated note withdrawing the iOS 6-minute ceiling. Otherwise both stay, and 001
     FR-016's note and 009 research record the timings and the reason. Android's ceiling and the flows'
     in-flow waits are unchanged in both cases.
- **Rationale**: measurement first, so the decision rests on per-attempt numbers rather than job totals;
  the options go from least to most intrusive; c changes flow files shared with Android, so it comes
  last and keeps the state guarantee explicit.
- **Alternatives**: running all flows in one `maestro test <dir>` session (one driver start, but the
  harness could no longer enforce a per-flow limit or retry one flow, which 001 FR-016 and A-17
  require); dropping `clearState` on iOS without a replacement (later features' flows depend on a clean
  state).

### R-6 Fixture review and approval (US2)

- **Decision**: unchanged from 009 R-6 and A-16: the agent views every candidate image and the contact
  sheet, writes one delegated-review entry per photo in `specs/009-foundation-amendments/research.md`
  (fixture id, origin folder and file, licence field, why chosen, checks, decision, date), sets
  `approvedBy: "claude (delegated by tombarreras)"` per fixture, and the census from the recording round
  is the final face check. Images go to a `faces-ml-models` branch merged by pull request, never to its
  main. A summary entry is added under "Delegated reviews" below.
- **Two-face photo**: chosen from an originals folder of one of the three new models (so it counts
  toward that model's minimum as well as satisfying `no-multi-face`), with the second face visibly
  smaller (009 A-15), and confirmed clear (`largest >= 1.2 * second`) on all three sets by the census.

### R-7 Run metrics collection

- **Decision**: `scripts/ci/run-metrics.ts --runs <id,id,…>` fetches, per run, the job list with
  durations (`gh run view <id> --json jobs`), the `android-build` and `ios` logs' cache restore and
  save lines and ccache summary (`gh run view <id> --log --job <job id>`), and the `verify-ios`
  artifact's `timings.json` (`gh run download`). It prints the Markdown tables that go into 009
  research: SC-005 (restore result per cache, saves skipped), SC-007 (iOS minutes, hit rate, under 30),
  US4 (per-attempt iOS timings, longest, all under 3 minutes). The parsing and verdicts are pure core
  functions (`packages/core/src/verify/ci-metrics.ts`).
- **API budget**: about 6 requests per run (one job list, two logs, one artifact list, one download),
  60 for all 10 runs, run once at the end. The single CI watcher polls no more often than every 2
  minutes; with about 45-minute runs that is at most about 25 polls per run.
- **Alternatives**: reading 30 logs by hand (error-prone); a CI step that posts metrics somewhere
  (needs storage outside the repository).

### R-8 Dependencies

No new npm dependency. Node 24 built-ins (`node:zlib` for the plants), the existing `yaml` 2.9.1 (flow
files) and `gh` (already used by `assets:fetch` and the pipeline). Maestro stays 2.12.1; CI actions stay
at the SHAs pinned in 009.

## Delegated reviews

None in the clarify or plan stages. The fixture approvals of US2 are recorded per photo in
`specs/009-foundation-amendments/research.md` (009 FR-022); a one-line summary per approval round is
added here when it happens.

- **Round 1 (2026-12-01, implement iteration 1)**: reviewed the selector's candidates for GenderModel2,
  HairStyleModel4 and EyeColorModel3 as numbered contact sheets, then each chosen fixture at its stored
  size; rejected 28 candidates (stock watermarks, logo or handle overlays, children, recognisable public
  figures, nudity, a CGI render, faces too small or turned away); approved `gender/`, `hair-style/` and
  `eye-color/pipeline-01..03`, the two-face collage `eye-color/pipeline-04` and `still/two-faces`
  (pending the census); published by faces-ml-models PR #2, merge `5b6aec49`. Details per photo in 009
  research "Delegated reviews".

## Implementation assumptions

- **A-17 Selector options for review rounds** (2026-12-01): `fixtures:select` had no way to leave out a
  photo rejected in review or to add the two-face photo that 010 T011 picks by hand, so it gained
  `--exclude <file>` (one `<folder>/<label>/<file>` per line: never picked, and dropped if already in
  the manifest) and `--include <file>` (one `<Model> <folder>/<label>/<file>` per line: added after the
  regular picks, only if it is the original of a held-out image, so 009 FR-020 still holds). Both lists
  stay outside the repository (they name private photos); the reasons are in the review records.
- **A-18 FR-024 in the selector** (2026-12-01): T010 expected the selector to add GenderModel2 and
  HairStyleModel4 to existing pipeline fixtures, but it did not. It now does so whenever either model is
  selected, on every pipeline fixture (`EVERY_PIPELINE_FIXTURE_MODELS`), and a fixture belongs to the
  model its id names (`gender/pipeline-01` is GenderModel2's), so the added models never count toward
  that model's own three picks and a re-run is a no-op. GenderModel2 and HairStyleModel4 therefore have
  39 pipeline fixtures each (3 own plus 36 others').
- **A-19 The two-face fixture is a collage** (2026-12-01): no natural photo in the held-out originals of
  the three models had two frontal faces with the second clearly smaller (about 1,000 originals viewed).
  A make-up collage of one woman (a large face and a smaller three-quarter face) was chosen as
  `eye-color/pipeline-04`; it counts toward EyeColorModel3 (4 pipeline fixtures). If the census does not
  find exactly a clear pair, T029 replaces it with the recorded fallback (gender `Male/56eaaab9`).
- **A-20 Recording and CI steps wait for the PR stage** (2026-12-01): this implement stage may commit but
  not push (pipeline rule), and `record-references.yml` and `ci.yml` dispatches need the branch on
  GitHub. So the recording round (T024 to T031), the APK plants run (T046), every CI measurement
  (T055 to T076, T082, T083) and the draft pull request (T003) are left unchecked for a later stage;
  everything local is done.

## Runs

- **2026-12-01**: main's first post-merge run 46678829077 was still `in_progress` when checked (T004),
  so the cache cleanup check (T040) waits for it.
- Draft pull request: PR #7, opened when the branch was pushed (T003); marked ready for review for the
  counted runs.
- **2026-12-01**: run 46678829077 completed (success, 15:53 UTC); cache cleanup checked (T040, recorded in
  009 research "Cache cleanup").
- **2026-12-09**: recording round and census commit a7d072a (T024 to T031, A-34).
- **2026-12-15/16**: new fixtures in CI (T034) and the pipeline close call (A-35): 009 research "New fixtures
  in CI".
- **2026-12-16**: APK plants run 49825393435 (`plants_16kb`, T046): 009 research "Planted failures".
- **2026-12-16/17**: counted runs 49873503840, 49877615532, 49885561106, 49894713459, 49906612117,
  49910562128, 49919784112, 49923482527, 49932875529, 49937538983 (T062, T063): 009 research "Counted
  runs" and "Counted-run metrics".
- **2026-12-17**: `ios_cache=skip` run 49945808652 against PR run 49945817601, both on eb39adf (T066): 009
  research "iOS cache comparison".

## Implementation assumptions (continued)

- **A-21 The iOS ccache never received a compile** (2026-12-01): main's warm build (run 46678829077)
  sent all 668 compiles through React Native's `ccache-clang.sh`, but ccache counted 0 calls in
  `$CCACHE_DIR` and the saved `ios-ccache-…` cache was empty. Xcode starts compiler processes without
  the job's `CCACHE_*` variables, so ccache used its default directory (and the wrapper's
  `CCACHE_BINARY` came only from the build setting). This is a defect in 009 FR-036 that would make
  SC-007 fail for a reason unrelated to the runners, so it is fixed rather than measured: the iOS
  job's "Install ccache" step writes `cache_dir`, `base_dir`, `compiler_check` and `max_size` into
  ccache's system config (`$(brew --prefix)/etc/ccache.conf`, which ccache always reads) and exports
  `CCACHE_BINARY`. The empty main cache was deleted (009 research "Cache cleanup"); the first main
  push after this merges saves a real one. Because the warm iOS cache only exists after that push,
  the FR-006 counted runs on this pull request measure a cold iOS build unless they start after a
  main push; this is recorded with the SC-007 numbers (T067) rather than worked around.
- **A-22 golden-preflight stays red until the recording round** (2026-12-01): the implement-stage verify
  gate reports 9 `stale-reference` errors (pipeline references for EyeColorModel3, GenderModel2 and
  HairStyleModel4 missing in the default, x86_64 and iOS sets). This is the intermediate state of A-10,
  not a code defect: the references can only come from the recorders (009 FR-023; never hand-written),
  and the recording round (T024 to T030) dispatches `record-references.yml` and `ci.yml` on the branch,
  which needs the branch on GitHub (A-20). Recording the default set locally on an attached phone was
  not used: it is the partial-path fallback (R-1), it installs the native app on the maintainer's
  phone and copies a test into the native checkout, and it would still leave the x86_64 and iOS sets
  missing. The check is not weakened or skipped; it turns green with the census commit (T030).
  Re-confirmed by the verify-fix stage (2026-12-01): the same 9 findings, no code defect; that stage
  may not push, so it cannot dispatch the recorders, and the gate stays red until the PR stage pushes
  the branch and the recording round runs. Re-confirmed again by the verify-fix stage after implement
  iteration 2 (2026-12-01, HEAD 8f75169): the same 9 findings; the branch is still not on GitHub
  (`git ls-remote origin 010-census-and-post-merge` is empty) and the host still has no `adb`, so no
  recorder can run from this stage. Removing the new fixtures from the manifest would make the check
  green but is the partial path (R-1, T031), which applies only after the arm64 recording fails in CI;
  it was not taken.
- **A-23 Implement iteration 2 had no local work left** (2026-12-01): every unchecked task needs the
  branch on GitHub (recorder dispatches, PR runs, counted runs) or follows the census commit. The host
  has no Android device or emulator tooling on PATH (no `adb`) and no iOS, so the references cannot be
  recorded locally either. `npm run verify:fast` gives the same result as A-22 (every check passes
  except `golden-preflight` with the 9 expected `stale-reference` findings; `secrets` is not run
  locally because gitleaks is not installed, and runs in CI). Nothing was weakened; the tasks stay
  unchecked for the PR stage.
- **A-24 Implement iteration 3 had no local work left either** (2026-12-01, HEAD 7cfde5d): the branch is
  still not on GitHub (`git ls-remote origin 010-census-and-post-merge` empty) and the host still has no
  `adb`, so the recording round (T024 to T031), T084/T085 and every CI-dependent task stay unchecked.
  `npm run verify:fast` matches A-22/A-23: every local check passes except `golden-preflight` (the same 9
  expected `stale-reference` findings); `secrets` not run (no gitleaks locally, runs in CI). Nothing was
  weakened, skipped or hand-recorded.
- **A-25 Verify-fix after implement iteration 3** (2026-12-01, HEAD 0a75634): `npm run verify:fast -- --only
  golden-preflight` still reports the same 9 `stale-reference` findings. The branch is still not on
  GitHub (`git ls-remote origin 010-census-and-post-merge` empty), the host still has no `adb`, and this
  stage may not push, so no recorder can produce the references here. Not a code defect; the check was
  not weakened and no reference was hand-written. It turns green with the census commit (T030) after
  the PR stage pushes the branch and the recording round (T024 to T027) runs, or via the T031 partial
  path if the arm64 recording fails in CI.
- **A-26 Verify-fix at HEAD 82e2933** (2026-12-01): `npm run verify:fast -- --only golden-preflight` still
  reports the same 9 `stale-reference` findings. Unchanged preconditions: `git ls-remote origin
  010-census-and-post-merge` is empty, `adb` is not on PATH, and this stage may not push. No code defect;
  the check was not weakened and no reference was hand-written. The references come from the recording
  round (T024 to T027) after the PR stage pushes the branch, and the check turns green with the census
  commit (T030).
- **A-27 Verify-fix at HEAD 9316077** (2026-12-01): `npm run verify:fast -- --only golden-preflight` still
  reports the same 9 `stale-reference` findings. Preconditions unchanged: `git ls-remote origin
  010-census-and-post-merge` is empty, `adb devices` (SDK platform-tools) lists no device or emulator,
  and this stage may not push, so neither `record-references.yml` nor `golden:record` can produce the
  references here. No code defect; nothing weakened, skipped or hand-recorded. Further verify-fix stages
  before the PR stage pushes the branch cannot change this outcome; the gate turns green only with the
  recording round (T024 to T027) and the census commit (T030), or the T031 partial path.
- **A-28 Implement iteration 4 had no local work left** (2026-12-01, HEAD 28493e0): every unchecked task
  still needs the branch on GitHub (recorder dispatches, PR and counted runs) or follows the census
  commit. `git ls-remote origin 010-census-and-post-merge` is empty, `adb` is not on PATH, and this stage
  may not push. `npm run verify:fast` matches A-22 to A-27: every local check passes except
  `golden-preflight` (the same 9 expected `stale-reference` findings); `secrets` not run (no gitleaks
  locally, runs in CI). Nothing was weakened, skipped or hand-recorded; the tasks stay unchecked for the
  PR stage and the recording round.
- **A-29 Verify-fix at HEAD 4028bb1** (2026-12-01): `npm run verify:fast -- --only golden-preflight` still
  reports the same 9 `stale-reference` findings (EyeColorModel3, GenderModel2, HairStyleModel4 pipeline
  references missing in the default, x86_64 and iOS sets). Preconditions unchanged: `git ls-remote origin
  010-census-and-post-merge` is empty, the SDK's `adb devices` lists no device or emulator, and this stage
  may not push, so no recorder can run. No code defect; nothing weakened, skipped or hand-recorded. The
  gate turns green only after the PR stage pushes the branch and runs the recording round (T024 to T027)
  and the census commit (T030), or the T031 partial path if the arm64 recording fails in CI.
- **A-30 Verify-fix at HEAD eee30e7** (2026-12-01): `npm run verify:fast -- --only golden-preflight` still
  reports the same 9 `stale-reference` findings. Preconditions unchanged: `git ls-remote origin
  010-census-and-post-merge` is empty, the SDK's `adb devices` lists no device or emulator, and this stage
  may not push, so no recorder can run. No code defect; nothing weakened, skipped or hand-recorded. Same
  outcome as A-22 to A-29: green only after the PR stage pushes the branch and the recording round
  (T024 to T027) and census commit (T030) run, or the T031 partial path.
- **A-31 Verify-fix at HEAD aeccd39** (2026-12-01): `npm run verify:fast -- --only golden-preflight` still
  reports the same 9 `stale-reference` findings. Preconditions unchanged: `git ls-remote origin
  010-census-and-post-merge` is empty, the SDK's `adb devices` lists no device or emulator, and this stage
  may not push, so no recorder can run. No code defect; nothing weakened, skipped or hand-recorded. Same
  outcome as A-22 to A-30.
- **A-32 Review findings on the census and the red gate, left open at HEAD 5c997e2** (2026-12-01): the
  review confirmed two blockers. First, `CENSUS_RULES_ENABLED` is still false and no pipeline reference
  has `faceCount` (SC-001, FR-001, FR-002, US1). Second, the manifest lists the GenderModel2, HairStyleModel4
  and EyeColorModel3 pipeline fixtures, but none of the three sets has references for them, so
  `golden-preflight` reports 9 `stale-reference` findings. Both need the recording round (T024 to T027)
  and the census commit (T030), and those need the branch on GitHub. Preconditions have not changed:
  `git ls-remote origin 010-census-and-post-merge` is empty, no `adb` is on PATH, and this review-fix
  stage may not push. Decisions: (a) no hand-written references and no flag switch-on without the
  recorded sets (FR-002, Principle IV). (b) The T031 partial path is not taken. Its trigger is a failed
  arm64 recording in CI, and no recording has been tried yet. Reverting the new fixtures now would also
  take them away from the recorders that must record them on this branch. FR-005 governs what may
  *merge*, and the Merge stage will not merge while the gate is red. (c) No new test was added: the
  preflight logic that catches both gaps (`stale-reference`, `census-missing`, the flag) is already
  covered in packages/core/src/golden/preflight.test.ts. A test asserting the flag is true would only
  restate the missing data. Both findings stay open until the PR stage pushes the branch and runs T024
  to T030, or runs T031 if the arm64 recording fails twice.
- **A-33 arm64 recording failed twice; partial path taken** (2026-12-01, CI stage): PR run 46713466990 was
  red only on `golden-preflight` (the 9 `stale-reference` findings of A-22). `record-references.yml -f
  set=arm64` (run 46715549698) failed on both attempts at "Enable KVM" with `Failed to open the device
  'kvm': Invalid argument`: the `ubuntu-24.04-arm` runner has no KVM, so the arm64 emulator cannot boot
  there. That is R-1's partial-path trigger (two failures, emulator cannot boot), so T031 was taken:
  `golden/fixtures.manifest.json` and `golden/models.lock.json` are back to their main state and the T022
  001 FR-007 note (c70b566) is reverted; the delegated-review records and the images in
  `faces-ml-models` stay. The x86_64 and iOS dispatches started alongside the arm64 one (runs 46715556446
  and 46715562699) were cancelled because they recorded against the new manifest. `CENSUS_RULES_ENABLED`
  stays false. The default set waits for the maintainer action of 009 A-10 ("Record the arm64 default
  set: attach the arm64 phone (SM-A546U1) and run `npm run golden:record -- --native <facebreak
  checkout>`").
- **A-34 Recorder workflow: gradlew is not executable** (2026-12-01, CI stage): `record-references.yml
  -f set=x86_64` against the reverted manifest (run 46716208564) failed with `spawn .../native/gradlew
  EACCES`: the native repository stores `gradlew` as mode 100644. Both "Prepare the runner's copy" steps
  now run `chmod +x native/gradlew` (only the runner's copy changes; the native repository is untouched).
  The PR gate was already green at aef68a3 (run 46716208584); the x86_64 and iOS census re-recordings of
  T031 are left for the next stage that can dispatch and commit them.
- **A-34 Full path with the maintainer's phone; census commit a7d072a** (2026-12-08 to 2026-12-09): the
  maintainer attached SM-A546U1, so A-33's partial path was undone (0af875e) and the default set was recorded
  locally (009 A-10 option 1, native 1.55 at 21efe0f, runtime 2.23.0). Findings on the way:
  1. record-references.yml also needed a placeholder `google-services.json` (the native repository does not
     track it; 0b32454, with a repo test); the next x86_64 attempt failed once on a Maven Central 429 and
     passed on the retry.
  2. A-9 did not hold as written: golden-ios checks reference coverage for every set before it runs, so a
     recording run fails in seconds while the default set lacks a manifest fixture. The default pipeline
     set therefore went in ahead of the census commit (38c654e, 7f12654) with the flag still false, and the
     stale x86_64 and iOS AgeModel5 overrides were removed (ed4e854) before the final recording runs.
  3. With the rules on, the only finding was age/pipeline-01, a near-tie on iOS only (3364/3249 px²;
     arm64 3136/2714, x86_64 3072/2714). AgeModel5 is at its minimum of 3, so the fixture was replaced
     (T029): the selector's automatic picks walk the ages-fresh folders in name order (1, 10, 100, 11, 12,
     ...) and offered minors, which the delegated review rejected; age/pipeline-04 is the adult photo
     ages-fresh/35/44facbbe-c109-4541-bc20-1bdf993151b2.jpg (faces-ml-models PR #3, f6756c5). The
     selector also left GenderModel2 and HairStyleModel4 off a fixture chosen by a --models AgeModel5 run
     (009 FR-024); fixed with a test in d628a6b.
  4. Drift (origin/main to a7d072a): no existing value moved by more than 0.02 on any set, including the
     arm64 runtime change 2.7.0 to 2.23.0; the only entries are the three new model files and the
     age/pipeline-01 to age/pipeline-04 swap.
  5. Both dispatched iOS recording runs (48213705031, 48293888482) hit the 45-minute job limit in e2e-ios
     after golden-ios had written complete results; this bears on SC-007 and US4.
- **A-35 Pipeline close calls pass; a 0.15 pipeline score cap** (2026-12-15, maintainer decision): the
  first PR run on the census state (48303084409, b9ff39c) failed `golden-android` on one check of 181:
  HairStyleModel4 on gender/pipeline-02 gave Men's Medium (0.348, Braided Pig Tails 0.262) against the
  x86_64 reference's Braided Pig Tails (0.316, Men's Medium 0.281). The input hash (8ed4904c) and face area
  (21463 px²) matched; native 1.55 and this app differ by up to 0.066 on the same emulator, the largest gap
  of the 111 x86_64 pipeline checks (next 0.04), and the reference margin was 0.035. Re-recording cannot
  change it (T035's causes, a wrong set or a stale lock, were ruled out). The maintainer judged the exact
  pipeline top label too strict for a "just for fun" app whose golden tests guard the port, not model
  accuracy. 001 FR-010 is amended: at pipeline level a different top label passes as a close call when
  the two labels are within 0.10 of each other in both the reference and the device result, and any score
  more than 0.15 from the reference fails (`PIPELINE_CLOSE_CALL`, `PIPELINE_MAX_DIFF` in
  packages/core/src/golden/comparator.ts). Model level keeps FR-009 (exact top label, ±0.02). Replaying
  that run's results through the new comparator: 181 pass, 0 fail, one close call (this one). The same
  run's dispatched iOS job (48303090244) failed on simulator `launch` and `install` timeouts before any
  comparison, which is runner flakiness (US4), not a golden finding.
  Follow-up the same day: run 49567649941 (437927a) passed every PR job, golden-android included. The
  dispatched run 49567696698 needed reruns: android-16kb hit the known "device offline" Maestro flake (passed
  on rerun); iOS twice got no macOS runner (cancelled after 15 minutes in the queue, zero steps); the third
  attempt built in 21 minutes, then golden-ios crashed when `simctl get_app_container` hung for a minute on
  the 56th results poll, and e2e-ios ran into the 45-minute limit. The harness now looks the data container
  up once per install instead of on every poll (scripts/verify/device/ios.ts), so the poll only reads a local
  file while the simulator runs the models.
- **A-36 Maestro 2.12.1 writes `commands.json`, not `commands-*.json`** (2026-12-16, T055): in run
  49587178640 the command metadata is at `<attempt>/<timestamp>/<flow>/commands.json`; the rows have the
  A-12 shape (`command.<name>Command`, `metadata.timestamp`, `metadata.duration`, plus `status`,
  `sequenceNumber`, `depth` and `evaluatedCommand`). The runner matched only `commands-*.json`, so every
  `phases` was omitted (A-12's fallback held: durations were still recorded). `readMaestroCommands` now
  accepts both names, with a test on the 2.12 layout. The run's `maestro test --help` lists
  `--[no-]reinstall-driver` ("On iOS, reinstalls xctestrunner driver ... Set to false to skip"), which
  R-5 option a uses.
- **A-37 Android emulator readiness; where the iOS job's time goes** (2026-12-16): PR run 49825990963 failed
  `e2e-android-16kb` in 12 s because both `adb install` attempts got `cmd: Can't find service: package`:
  CI's emulator step leaves the device online before the package manager is up, and the install retry
  fired at once. `AndroidDevice` now waits (up to 2 minutes, never failing on its own) for `pm path android`
  after boot, for an already-online device, and before the install retry. The plants run 49825393435 hit a
  separate Maestro driver crash in `e2e-android-16kb` (the known "device offline" family). Its iOS job
  (old code, before R-5 a and b) hit the 45-minute limit 7 minutes into e2e-ios: build 20 min, golden-ios
  16 min. In the green run 49587178640 golden-ios took 12.4 minutes, of which the app's golden run was
  5.3 (results.json `startedAt` to `finishedAt`); most of the rest is the simulator boot before install.
  This bears on SC-007 and the R-9 plan B decision (T067).
- **A-38 Android flow retries wait for the device to recover** (2026-12-16): in PR run 49838524008
  (a6d5cfa, the install fix working) and plants run 49825393435, `e2e-android-16kb` failed both smoke
  attempts with Maestro's `DeviceServerDiedException ... device offline` a few seconds into `launchApp`
  (clear state, then launch). The emulator log shows Google Play services and the keyboard crashing and
  being rescheduled and adbd dropping its host connection at that moment; the retry started 4 s later and
  hit the same state. The harness now calls an optional `beforeRetry` before a flow's retry; on Android it
  waits for the device to be online again and for the package service, then pauses 15 s. The one-retry
  rule (001 FR-016) is unchanged; a flow that passes on retry is still reported flaky.
- **A-39 Let a freshly booted emulator settle before the first flow** (2026-12-16): A-38's recovery did
  not save PR run 49842689158 (af313d5). Attempt 1 failed with `Maestro Android driver did not start up in
  time`, attempt 2 with `device offline` half a second into the flow (adbd: `host-17: connection
  terminated: write failed`); there was no adb server restart. The 16 KB lane has the same emulator
  configuration as the `android` lane, which passes, but `android` runs golden-android for several minutes
  first while `android-16kb` starts Maestro about 30 s after boot, while Play services is still doing
  first-boot work. The Android E2E driver now waits after install until the 1-minute load average is below
  the core count (polling every 10 s, at most 3 minutes, logging the readings, never failing on its own)
  and sets `MAESTRO_DRIVER_STARTUP_TIMEOUT` to 60 s.
- **A-40 SC-007 loosened** (2026-12-16, maintainer decision): the iOS job sits at its 45-minute limit
  (build about 20 minutes, golden-ios 12 to 16, e2e-ios about 6) and shared macOS runners were not assigned
  at all four times in two days. The 30-minute warm target would very likely miss and trigger research
  R-9 plan B and a second set of 10 counted runs. For a "just for fun" app the maintainer chose to loosen
  it: 009 SC-007 is met when at least 80% of the counted iOS jobs that got a macOS runner finish within the
  45-minute limit; a job with no runner (cancelled with no step) is listed and not counted. Plan B and the
  second set are dropped, FR-041's amendment of 001 SC-003 is not made, and 001 SC-003 carries a dated note
  that iOS keeps 45 minutes. `sc007Verdict` and the SC-007 table now report each iOS job's outcome
  (`finished`, `timeout`, `no-runner`); tasks T067, T068, T075 and T076 are updated to match.
- **A-41 Android fixes hold; the iOS artifact must survive a timeout** (2026-12-16): run 49846968715 and
  PR run 49847006193 (d3bfed9) passed every Android job, the 16 KB lane included (A-37 to A-39). The
  dispatched iOS job hit the 45-minute limit: build 18 min, golden-ios 16.5 min, e2e-ios still running
  after 9 min (the T055 baseline took about 6). `Upload verify-ios` then failed with `An error has occurred
  during zip creation`, most likely because a simulator screen recording was still being written, so the
  run left no timings for T058. The iOS job now stops `simctl io` recordings in an `always()` step before
  the upload. T058 is repeated; if e2e-ios is again slower than the baseline, R-5 options a and b are
  reverted.
- **A-42 The 16 KB emulator ran out of memory** (2026-12-16): with A-39's idle wait the load fell from 13.4
  to 1.9 before the first flow, yet run 49858430327 and PR run 49858448519 (333860e) still failed both smoke
  attempts on `device offline` during `launchApp`. The device log at that moment shows the low-memory
  killer (`min watermark is breached`) killing Chrome and Settings and services rescheduled "for
  mem-pressure", and adbd dropping its host connection in the same burst. The 16 KB-page image uses more
  memory than the 4 KB one and the AVD had the default RAM. The emulator now gets 4 GB on both start paths
  (`ram-size: 4096M` for the emulator-runner step, `-memory 4096` for the sdkmanager fallback); the
  GitHub Linux runners have 16 GB.
- **A-43 How the counted runs are started** (2026-12-16): `gh run rerun` keeps the run ID and adds an
  attempt, and scripts/ci/run-metrics.ts reads only a run's latest attempt, so reruns would hide earlier
  counted runs. Each counted run is therefore a separate PR run: run 1 is the `ready_for_review` run,
  later ones are started by a push (an empty commit, or a commit carrying only these records). Code is
  final at 7cfaa3b, whose PR gate was green (49867782287, android re-run after a corrupt system-image
  download on the runner). A run is skipped with a note only if it is cancelled by a newer push.
- **A-44 A system "isn't responding" dialog covered the app** (2026-12-16): counted run 3 (49885561106)
  failed `e2e-android-16kb` on `Assert that id: main-screen is visible` in both attempts. The app had
  started (`Running "main"`) and memory was fine (no low-memory kills, 4 GB, A-42), but the screenshot shows
  "Pixel Launcher isn't responding" over it: the busy emulator's launcher hit an ANR. The Android E2E
  driver now sets `settings put global hide_error_dialogs 1` before installing, as test devices usually do.
  This is a harness defect fix for the Android lanes only; it does not touch the iOS job or the flows, so
  the counted window continues (T063).
- **A-45 A job timeout is not a push cancel** (2026-12-16): counted run 4 (49894713459) ended with run
  conclusion `cancelled` because its iOS job hit the 45-minute limit (the build alone took 27 minutes on that
  runner; golden-ios 14). The gate still ran and failed. `countedRun` had treated every cancelled run as
  "cancelled by a newer push" and dropped it; it now does so only when the gate did not finish, so run 4
  counts with iOS outcome `timeout`. Metrics code only; the counted window continues.
- **A-46 Golden results read while still being written** (2026-12-16): counted run 6 (49910562128) failed
  `golden-android` with `golden-results.json is invalid: Unterminated string in JSON at position 46592`:
  the poll took any non-empty file as finished while the app was still writing it. The poll now keeps
  going until the file parses as JSON, and reports it invalid only if it still does not parse at the
  10-minute deadline. The change is in the golden check that both platforms use; it alters neither timing
  nor what is compared, only how a half-written file is treated, so it is not taken to restart the
  window (T063). The same run's iOS job timed out (build 19 min, golden-ios 15.5, e2e-ios cut off).
- **A-47 `gh run view --log` can label every step UNKNOWN STEP** (2026-12-17): for counted runs 1 to 8,
  run-metrics reported both Android cache restores as `unknown` because every log line carried the step
  name `UNKNOWN STEP`; the raw job log showed exact hits. `countedRun` now falls back to the log lines that
  name the cache's key prefix (`gradle-Linux-`, `ccache-Linux-`) when no step name matches, and SC-005
  reads 10 of 10. Metrics code only.
- **A-48 The gate warns on iOS runner problems instead of failing** (2026-12-17): after the counted runs
  (SC-007 not met: 3 of 7 iOS jobs with a runner hit the 45-minute limit, 3 more got no runner) and the
  two runs on eb39adf (49945808652, 49945817601: every Android job passed, iOS cancelled at the limit),
  the maintainer chose to block on real iOS results only. 001 FR-020 is amended: a cancelled iOS job (job
  timeout or no macOS runner) and an iOS job whose every failed check is a simulator command timing out
  (`launch: timed out after 1m`, `install: timed out after 2m`, as in 48303090244) pass the gate with a
  warning. A golden mismatch, a failing or timed-out e2e flow, a golden run that times out, a build
  failure, and any failure the classifier cannot read still fail it. The iOS job writes `failure_kind`
  (`none`, `infra`, `test`) from artifacts/verify/summary.json (scripts/ci/ios-failure-kind.ts); the gate
  reads it from `needs` (scripts/ci/gate.ts). The simulator step list is checked against
  scripts/verify/device/ios.ts by a test, so a renamed step cannot silently become a warning.
  Follow-up the same day: the first run with the rule (50074150401) got no macOS runner, and `needs`
  reported the iOS result as `abandoned`, not `cancelled`, so the gate read it as a failure. The gate now
  reads `abandoned` as `cancelled`; any other unknown result still fails.
- **A-49 `simctl terminate` of an app that never ran hangs the simulator** (2026-12-20): from 005's last run
  (50506255908) through 008's (50630687216), every iOS job built the app and then lost its device checks
  the same way: after a normal boot (about 4 minutes) and install, `simctl terminate` of the not yet
  running app did not return within 30 s, then `launch` timed out, and every later `install` timed out
  too, so no golden or e2e ran on iOS for 006, 007 or 008. The passing run 50494006838 used the same
  runner image (macos-26-arm64 20261215.0569) and the same simulator; there `terminate` returned at
  once ("found nothing to terminate"). So the simulator service hangs at random and stays hung. In CI
  only, `IosSimulator` now treats a simctl timeout on the booted simulator as a hung service: it kills
  CoreSimulatorService, shuts the simulator down, boots it again, waits for `bootstatus`, and retries
  the call once. At most two restarts per verify run (MAX_SIMULATOR_RESTARTS), as each costs a boot. A
  call that still times out fails as before, so the gate's `infra` classification (A-48) is unchanged.
  First run with the restart (50643324754): golden-ios's `terminate` hung, the restart worked, and the
  very first `terminate` after the fresh boot hung again; meanwhile e2e-ios, which launches the app
  before terminating it, ran its first flow. So the trigger is `simctl terminate` of an installed app
  that has not run since the install or boot, not a random service hang. `IosSimulator` now
  terminates only an app launched since the last install or restart (by the harness or by Maestro),
  and a hung terminate gets a restart without being asked again. The restart stays as the fallback.
- **A-50 The iOS verify step stops before the job does, so a slow run leaves its evidence** (2026-12-22):
  dispatched run 51091020311 (with A-49) ran Verify for its full 43 minutes before the job's 45-minute
  limit cancelled it; the upload step then failed and no job log was published, so nothing showed
  how far golden-ios and e2e-ios got. The Verify step now has `timeout-minutes: 38`, which leaves the
  recording, summary and upload steps time to run. A step timeout fails the job instead of cancelling
  it, and a verify stopped that way may have written no summary, which A-48 classifies as `test`. So
  the step records its start time (`IOS_VERIFY_STARTED`) and the Classify step, given the limit
  (`IOS_VERIFY_LIMIT_MIN`), classifies a missing summary as `infra` when the step ran within a minute
  of its limit: a slow run still only warns, as the job timeout did. A summary that exists is
  classified as before.
- **A-51 The simulator restart must stop the simulated device, not only the service** (2026-12-22):
  run 51139051938 (with A-49 and A-50) passed golden-ios 181/181, golden-still-ios and
  golden-share-ios with no restart, so A-49's trigger was real. The next run, 51152292053 on the
  same code, hung anyway: golden-ios's first `launch` after a fresh install, e2e-ios's `terminate`
  right after its warm-up launch, and later `install` calls all timed out. So the service also hangs
  without A-49's trigger, at random. The restart did not help: after `killall` of CoreSimulatorService
  the new service reported the device as already shut down (`shutdown` exit 149, "current state:
  Shutdown"), `bootstatus` said "Device already booted" at once, and the retried `launch` hung again.
  The device's own processes kept running under the dead service. The restart now also kills the
  device's `launchd_sim` (`pkill -9 -f launchd_sim`) before `shutdown`, `boot` and `bootstatus`, so it
  boots a fresh device. The retry of that run (attempt 2) got no macOS runner ("not acquired …
  capacity constraints"), which the gate counts as cancelled (A-48).
- **A-52 iOS runs three end-to-end flows, not all of them** (2026-12-30, maintainer's decision): the
  full set never finished on iOS after 002. The CI app is x86_64 under Rosetta (001 A-13). In run
  51139051938 e2e-ios had about 13 minutes left after the build and the golden checks; a launch took
  42 to 88 s, the first result about 60 s and each tap about 20 s, so `classifier-persistence` timed
  out at 6 minutes twice and only the second flow was reached. `e2e-ios` now runs only the flows
  tagged `ios`, each with one launch and at most one tap: `smoke` (launch, camera frames),
  `share-live` (detector, model, result, share composition) and `locale-hebrew-per-app` (iOS per-app
  language, right-to-left layout). Estimate from those step times: about 9 minutes without a retry.
  Lost on iOS: end-to-end runs of the still screen, the other classifiers, premium, settings and the
  other locales. Android still runs those flows, and on iOS the golden, still-orientation and
  share-image checks still run. Rejected: splitting the flows over several macOS jobs (runners are
  often not assigned, A-48) and a simulator-only face detector (it would not test the shipped one).
  001 FR-015 and constitution Principle V (1.5.0) are amended.
- **A-53 iOS e2e: driver start-up limit, flow order and results kept on a time-out** (2026-12-30): the
  first runs with three flows (A-52, run 52880280992) passed no flow. With a warm cache the build took
  7 minutes and e2e-ios had 19. (1) Maestro's iOS driver was ready 140 s after its first start, past
  the default limit, and did not start in either `share-live` attempt after the simulator restart.
  `iosE2eDriver` now sets MAESTRO_DRIVER_STARTUP_TIMEOUT to 4 minutes, below the 6-minute flow limit.
  (2) The second Hebrew attempt launched the app, then the driver's first query of it hung to the
  limit: one app process, no crash, no reload loop; an app freeze and a simulator hang are not told
  apart yet. `smoke` now runs first and flows with a `# device-setup:` last, so that flow cannot
  use up the others' time. (3) Verify was stopped at 38 minutes with no summary.json, which A-50
  classes as `infra`, so failures before the limit were hidden. The harness now rewrites
  artifacts/verify/progress.json after each check and e2e does the same per flow; on a time-out,
  scripts/ci/ios-failure-kind.ts reads both, annotates every failure, and answers `test` if one is
  real. A driver that did not start is `infra` (001 FR-020 amended). The restart of A-51 does reboot
  the device: SpringBoard, backboardd and locationd had new process ids after it.
  First run with these changes (52912765401): `smoke` passed and the driver started every time.
  `share-live` showed a result, but its Share tap took 78 s and the next check failed; on the retry the
  main screen was not found within its limit. The app did not crash. The likely cause is load:
  `share-live` and the Hebrew flow run live classification at 15 fps, `smoke` does not, and each
  `share-live` recording was over 700 MB. Both now use 2 fps on iOS and keep 15 on Android. The
  1.6 GB artifact also took the upload past the 45-minute job limit, and the gate read the cancelled job
  as a runner problem although the classifier had said `test`; a cancelled iOS job with `test` now
  fails the gate.
