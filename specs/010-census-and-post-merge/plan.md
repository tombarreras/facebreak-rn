# Implementation Plan: Face census, new pipeline fixtures and post-merge validation

**Branch**: `010-census-and-post-merge` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/010-census-and-post-merge/spec.md`

## Summary

Finish the parts of 009 that needed 009 on main, building on 009's tooling rather than re-planning it
(`specs/009-foundation-amendments/plan.md`):
- **Recording round (US1, US2)**: select 3 full-photo pipeline fixtures each for GenderModel2,
  HairStyleModel4 and EyeColorModel3 plus one two-face photo, under delegated review; publish them to
  `faces-ml-models` by pull request; record the arm64 set first, then x86_64, through
  `record-references.yml` dispatched on this branch, and the iOS set from a dispatched CI run; commit all
  three census-bearing sets together with `CENSUS_RULES_ENABLED = true` (R-1). A new `golden:drift`
  report lists every moved value for the commit (R-2). If arm64 cannot be recorded, the partial path of
  FR-005 applies and the feature reports that one step as blocked.
- **CI validation (US3)**: 16 KB plants on the real APK through a dispatch-only `plants_16kb` input
  (R-3); cache cleanup check, SC-005, SC-006 (due 2026-12-08), SC-007 and the FR-042 cold comparison,
  collected by a `run-metrics` script (R-4, R-7).
- **iOS flow overhead (US4)**: per-attempt timings with a phase breakdown for every flow, then reductions
  tried from least to most intrusive, then the ceiling decision of FR-007 over the last set of 10 counted runs (R-5).

All decisions and assumptions: [research.md](research.md) (R-1 to R-8, A-1 to A-16).

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 (native type stripping) for scripts;
GitHub Actions YAML; Maestro flow YAML.

**Primary Dependencies**: unchanged from 009: Expo SDK 58 (`expo` 58.0.26), React Native 0.88.1,
@react-native-ml-kit/face-detection 2.0.1, sharp 0.35.5, yaml 2.9.1, Jest 30.5.2, Maestro 2.12.1, `gh` CLI.
No new npm dependency and no new CI action (R-8).

**Storage**: committed JSON (`golden/fixtures.manifest.json`, `golden/models.lock.json`,
`golden/references/**`); private fixture images in `tombarreras/faces-ml-models`; CI artifacts
(`verify-*`, `references-*`); measurements as Markdown in `specs/009-foundation-amendments/research.md`.

**Testing**: Jest projects `core` (Node) and `app`, `tests/repo/` repository tests, planted failures per
[quickstart.md](quickstart.md), CI `golden-android`, `golden-ios`, Maestro on the Android emulators and
the iOS simulator.

**Target Platform**: Android (CI emulators API 35 x86_64 `google_apis` and `google_apis_ps16k`; recording
emulators API 35 x86_64 and arm64-v8a), iOS (CI simulator on macos-26, Xcode 26). The dev machine is
Windows: builds, recording and device checks run in CI; selection, publishing, preflight and unit tests
run locally.

**Project Type**: mobile app (Expo) with the `@facebreak/core` workspace package; this feature touches
only tooling, fixtures, references, tests, CI and spec notes. No user-facing change.

**Performance Goals**: 009's: `android-build`, `android`, `android-16kb` under 30 minutes; warm iOS job
under 30 minutes in 9 of 10 runs (SC-007); every iOS flow attempt under 3 minutes if achievable (US4);
`verify:fast` under 2 minutes locally.

**Constraints**: no fixture image, model or credential committed (Principle VI, FR-004); the census rules
never on without the references and never weakened (FR-002); `faces-ml-models` changes only through a
merged pull request; one CI watcher, polls at least 2 minutes apart; native app read-only; no
machine-level installs.

**Scale/Scope**: 14 models; pipeline fixtures 29 → at least 39 (9 new for the three models plus the
two-face fixture, unless the two-face photo is one of the 9); 3 reference sets × 14 pipeline files;
10 counted CI runs plus about 5 dispatched runs (arm64, x86_64, iOS recording, `plants_16kb`,
`ios_cache: skip`).

No NEEDS CLARIFICATION remains: every open point is settled in research.md.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, plan and tasks before code; behaviour changes update the spec first | spec.md is clarified (2 sessions) and names the 009 requirements it delivers. The only changes to earlier specs are dated amendment notes in 001 (FR-007, FR-016, and SC-003 if SC-007 is met), each required by 009 FR-044 or this spec's FR-007. Plan-level choices are research A-5 to A-14 | PASS |
| **II. Pure TypeScript Core** | Logic in the platform-free core, tested under Node Jest; adapters thin | New pure functions with `*.test.ts`: `referenceDrift` (golden), `flowPhases` and the timing verdict (`verify/flow-timings.ts`), `plantAlignment` (`native/plants.ts`), CI metric parsing and verdicts (`verify/ci-metrics.ts`). `gh`, file system, zlib and `xcrun simctl` stay in `scripts/`. No app (`src/`) logic changes; `core-boundary` keeps enforcing the split | PASS |
| **III. Injectable Camera Pipeline** | Camera features testable without a camera | No camera code changes. All flows keep the fake frame source; the iOS reductions change only how the harness starts flows | PASS |
| **IV. Golden-Output Model Tests** | Every model has golden tests with tolerance; intentional changes called out | Pipeline coverage reaches every model (SC-002) and the census rules make the gate reject coin-toss fixtures. References come only from the recorders (no hand edits; the partial path reverts rather than filters, R-1). Every value that moves by more than 0.02 is listed in the recording commit by `golden:drift` (R-2). Model-level references and the 0.02 tolerance are unchanged (A-8) | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow on the fake camera, passing on iOS and Android | No user-facing feature added. Flows keep running on both platforms; their own waits and assertions are unchanged. If option c of R-5 is used, the clear-state guarantee is kept on both platforms and asserted by repository tests | PASS |
| **VI. No Secrets in the Repository** | No keys or credentials; secrets from CI stores | Fixture images stay in the private store; the APK plants run in CI on the decrypted APK in `$RUNNER_TEMP` and upload only a Markdown table; no new secret (the dispatch input reuses `FACEBREAK_ASSETS_TOKEN` exactly as `android-build` does today) | PASS |
| Tech constraints | Expo + TS strict; Jest + Maestro; no tracking SDKs; on-device inference | No runtime dependency added; no app behaviour changed | PASS |
| Release & migration | App ID, versionCode > 54, premium, staged rollout | Unchanged | PASS |
| Workflow & gates | Constitution Check; merge gates; autopilot; delegated reviews | Nothing on the gate is removed or weakened; the census rules switch on (the gate gets stricter). Fixture approvals are delegated reviews recorded per photo in 009 research with `approvedBy: "claude (delegated by tombarreras)"`, images merged into `faces-ml-models` by pull request. The only possible maintainer-only item is the arm64 phone recording (009 A-10), reported as a blocker, never worked around | PASS |

**Result**: no violations. Complexity Tracking is empty.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- the drift, timing, plant and metric functions take plain objects or bytes and return values; no Node,
  React Native or Expo import (II);
- the census commit contract keeps references recorder-only and makes FR-002's single switch-on
  checkable in one commit; drift is reported, not gated, so no check is weakened (IV);
- `plants_16kb` runs only on `workflow_dispatch`, so pull request gates are unchanged; its output is a
  table, never the APK (VI);
- the ceiling decision table changes `IOS_FLOW_TIMEOUT_MS` only in the tightening direction, and only
  with 10 runs of evidence (V, 001 FR-016).

Still PASS. Known risks, each with a defined honest outcome: the arm64 emulator may not boot on
`ubuntu-24.04-arm` (partial path, blocker naming the maintainer action); SC-007 may need plan B (measured
and recorded); US4 may not reach 3 minutes (ceiling stays 6 minutes with the timings recorded); SC-006
may fall after the rest is done (recorded pending, due 2026-12-08).

## Project Structure

### Documentation (this feature)

```text
specs/010-census-and-post-merge/
├── spec.md
├── plan.md              # this file
├── research.md          # R-1..R-8, A-1..A-16, delegated reviews summary
├── data-model.md        # filled 009 entities and new ones (drift, timings, counted run)
├── quickstart.md        # validation scenarios and plants
├── contracts/
│   ├── recording-round.md   # commands, golden:drift, the census commit, partial path
│   ├── flow-timings.md      # timings.json, phases, reductions, ceiling decision
│   └── ci-validation.md     # plants_16kb input, plant script, run-metrics, records
└── tasks.md             # Phase 2 (/speckit-tasks; not created here)
```

009's measurements and fixture reviews go into `specs/009-foundation-amendments/research.md` (spec US3);
009's tasks.md items moved here (FR-003) get pointers to their outcomes.

### Source Code (repository root)

Only files this feature adds (+) or changes (~):

```text
.github/workflows/ci.yml                    ~ workflow_dispatch input plants_16kb and its android-build step;
                                              iOS 45-minute comment cites 001 SC-003 note (only if SC-007 met);
                                              plan B DerivedData cache (only if SC-007 not met)

packages/core/src/
├── golden/
│   ├── drift.ts                            + referenceDrift (+ drift.test.ts)
│   └── preflight.ts                        ~ CENSUS_RULES_ENABLED = true (census commit only)
├── native/plants.ts                        + plantAlignment, 64-bit library choice (+ plants.test.ts)
└── verify/
    ├── flow-timings.ts                     + flowPhases, allUnder (+ tests)
    └── ci-metrics.ts                       + restore/save line, ccache stats and timings parsing; verdicts (+ tests)

scripts/
├── golden/drift.ts                         + `golden:drift` CLI (package.json script)
├── verify/
│   ├── native-16kb-plants.ts               + three planted copies, runs native-16kb on each
│   ├── e2e/maestro-runner.ts               ~ per-attempt timing, phases; IOS_FLOW_TIMEOUT_MS per decision
│   ├── checks/e2e-device.ts                ~ writes timings.json
│   └── device/ios-drivers.ts, ios.ts       ~ R-5 reductions (driver reuse, warm-up launch, data reset)
└── ci/
    ├── run-metrics.ts                      + SC-005 / SC-007 / US4 tables from gh
    └── step-summary.ts                     ~ flow timings line

e2e/flows/*.yaml                            ~ only if R-5 option c: clearState under runFlow when Android

golden/
├── fixtures.manifest.json                  ~ new pipeline fixtures, two-face fixture, still/two-faces,
│                                             GenderModel2/HairStyleModel4 on existing fixtures
├── models.lock.json                        ~ source.commit after the faces-ml-models merge
└── references/{pipeline,x86_64/pipeline,ios/pipeline}/ ~ re-recorded with census; new model files

tests/repo/
├── ci-workflow.test.ts                     ~ plants_16kb only on workflow_dispatch
└── e2e-flows.test.ts                       ~ only if option c: new assertion of the clear-state guarantee

specs/001-test-ci-foundation/spec.md        ~ dated notes: FR-007; FR-016 (decision); SC-003 (if met)
specs/009-foundation-amendments/research.md ~ records (contracts/ci-validation.md "Records"), reviews
specs/009-foundation-amendments/tasks.md    ~ moved tasks point to their 010 outcomes
```

**Structure Decision**: no new folders. Pure rules go into existing core modules (`golden/`, `native/`,
`verify/`), I/O into `scripts/`, following 009's layout.

## Implementation notes for tasks

Order that keeps main safe and measures the final code:
1. **Tooling first** (local, unit-tested): `referenceDrift` and `golden:drift`; flow timings and
   `timings.json`; `plantAlignment` and `native-16kb-plants.ts` with the `plants_16kb` input;
   `ci-metrics` and `run-metrics.ts`. Push; open the pull request (draft).
2. **Cache cleanup check** (T045) once main's post-merge run 46678829077 has finished and pruned (A-14).
3. **Plants** (T040): dispatch `plants_16kb=true`; record.
4. **Fixtures** (T077, T089 two-faces half): select, review, publish by pull request, manifest, lock.
5. **Recording** (T079): arm64 first; then x86_64 and iOS; preflight with the rules on; re-select if a
   fixture is a near-tie or faceless; census commit with drift list. Partial path if arm64 is blocked.
6. **Census plants and CI goldens** (T080); 001 FR-007 note (T081).
7. **US4 reductions**: measure one run, apply options in R-5 order, keep what helps.
8. **Counted runs** (T046, T053, US4): mark the pull request ready; 10 consecutive full runs with one
   watcher; `ios_cache=skip` comparison on the head commit; `run-metrics.ts`; plan B if SC-007 fails.
9. **Decisions and notes**: iOS ceiling (FR-007), 001 SC-003 (T054; amended only if the first set of 10
   runs meets SC-007, A-15), 001 FR-016 note; SC-006 recorded or
   pending until 2026-12-08; walk 009 quickstart §3, §4, §6, §7 (T094).

Changes made after step 8 that touch the iOS job or flows restart the 10-run count (A-13).

## Complexity Tracking

No constitution violations, so nothing to justify.
