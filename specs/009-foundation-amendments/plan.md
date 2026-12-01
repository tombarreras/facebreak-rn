# Implementation Plan: Foundation amendments

**Branch**: `009-foundation-amendments` | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/009-foundation-amendments/spec.md`

## Summary

Extend 001's test and CI foundation with everything specs 002 to 008 ask of it, and close 001's open
follow-ups, without re-planning what 001 built:
- **16 KB pages**: a new `native-16kb` check reads the packaged APK's native libraries (ELF segment
  alignment, ZIP storage and offset) and the prebuilt libraries of every resolved Android dependency for
  every ABI, with a portable TypeScript reader (research R-1, R-2); a parallel CI job runs the Maestro
  flows tagged `16kb` on a 16 KB-page API 35 emulator (R-3).
- **Release guard**: one registry of test-only surfaces (`scripts/verify/release-guard/surfaces.json`),
  checked in three passes: coverage of every `src/testing/` module, markers present in the test bundle,
  markers absent from the production bundle (R-4).
- **Golden fixtures**: a per-platform face census in pipeline references, the near-tie rule and a
  required clear multi-face fixture (R-5); 3 full-face pipeline fixtures each for GenderModel2,
  HairStyleModel4 and EyeColorModel3, found by fixing the selector's file-name matching (A-8, A-9) and
  approved under delegated review; references recorded by 001's procedure plus a manual CI recording
  workflow (R-7); per-model pipeline minimums; derived top-label margins (A-17).
- **Still-image fixtures** for 004 with verified properties (R-11).
- **Gate extensibility**: one check definition with its CI job (R-10).
- **Caches**: Android caches saved only on main and pruned (R-8); the useless Pods cache replaced by an
  iOS ccache that survives prebuild, saved by a main-only warm run (R-9); 001 SC-003 amended once
  SC-007 is met.

All decisions and assumptions are in [research.md](research.md) (R-1 to R-12, A-1 to A-21).

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 (native type stripping) for scripts;
Kotlin for the native reference recorder (`tools/golden-recorder/`); Groovy for one Gradle init script;
GitHub Actions YAML.

**Primary Dependencies**: unchanged from 001: Expo SDK 58 (`expo` 58.0.26), React Native 0.88.1,
expo-build-properties 58.0.12 (`ios.ccacheEnabled`), @react-native-ml-kit/face-detection 2.0.1,
sharp 0.35.5, yaml 2.9.1, Jest 30.5.2, Maestro 2.12.1. No new npm dependency (R-12). CI additions:
Homebrew ccache on macOS, API 35 `google_apis_ps16k` x86_64 image, API 35 arm64 image (manual
recording workflow only).

**Storage**: committed JSON (`golden/`, `fixtures/synthetic/synthetic.json`,
`scripts/verify/release-guard/surfaces.json`); committed synthetic images (`fixtures/synthetic/still/`);
private fixture images in `tombarreras/faces-ml-models` (`facebreak-rn-fixtures/`), fetched by checksum;
GitHub Actions caches (main only).

**Testing**: Jest projects `core` (Node) and `app` (jest-expo), repo tests in `tests/repo/`, planted
failures per [quickstart.md](quickstart.md), Maestro on the 4 KB and 16 KB emulators and the iOS
simulator.

**Target Platform**: Android (CI emulators API 35 x86_64: `google_apis` and `google_apis_ps16k`), iOS
(CI simulator on macos-26, Xcode 26). Dev machine is Windows: Android and iOS builds and device checks run
in CI; static checks, release guard, preflight and the 16 KB check's unit tests run locally.

**Project Type**: mobile app (Expo, Continuous Native Generation) with the `@facebreak/core` workspace
package; this feature touches only tooling, fixtures, tests and CI.

**Performance Goals**: `android-build` and `android` stay under 30 minutes; `android-16kb` under 30
minutes; warm iOS job under 30 minutes in 9 of 10 runs, cold under 45 (SC-007); full gate under 45
minutes (SC-008); `verify:fast` stays under 2 minutes locally (the release guard adds one test-variant
export, about 15 s).

**Constraints**: no fixture images, models or secrets committed (Principle VI, FR-045); repository cache
total at most 8 GB of 10 GB (SC-006); at most one CI watcher and polls no more often than every 2 minutes;
the native app at `C:\projects\tombarreras\facebreak` is read, never modified (the recording workflow
uses a read-only checkout and changes only the runner's copy); no machine-level installs on the dev
machine.

**Scale/Scope**: 14 models; pipeline fixtures grow from 29 to at least 38 plus one multi-face fixture;
about 13 still-image fixtures; 3 initial registry entries; 5 CI device/build jobs plus `changes`,
`static` and `gate`.

No NEEDS CLARIFICATION remains: every open point is settled in research.md.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, plan and tasks before code; behaviour changes update the spec first | spec.md is clarified (5 clarifications) and validated (`checklists/requirements.md`). Changes to 001's text (SC-003; FR-006, FR-007, FR-010 extensions) are made as dated amendment notes in 001's spec (FR-044). Plan-level interpretations are research assumptions A-6 to A-21 | PASS |
| **II. Pure TypeScript Core** | Logic in the platform-free core, tested under Node Jest; adapters thin | New pure core modules: `native/` (ELF and ZIP parsing, 16 KB verdicts), `release-guard/` (registry schema and coverage rules), `golden/census.ts` (census, near-tie, margins, minimums) and the still-image property rules; each with `*.test.ts`. File system, Gradle, sharp and adb stay in `scripts/`; the ML Kit adapter only gains `detectFaces` returning rectangles. `core-boundary` and the Node-only Jest project keep enforcing it | PASS |
| **III. Injectable Camera Pipeline** | Camera features testable without a camera | No camera code changes. The 16 KB lane runs the smoke flow on the fake frame source; the fake frame source stays the first release-guard entry | PASS |
| **IV. Golden-Output Model Tests** | Every model has golden tests with tolerance; intentional changes called out | Coverage widens: every model gets pipeline-level references (SC-003), with per-model minimums that cannot decrease, a census and the near-tie rule so goldens are not decided by a coin toss. New references are recorded only by the documented recorders (no hand edits, FR-023). Re-recorded existing references that move (new device, A-10) are called out in the commit. Tolerance (0.02) unchanged | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow on the fake camera, passing on iOS and Android | No user-facing feature is added. The smoke flow additionally runs on a 16 KB-page emulator (tag `16kb`), and the tag mechanism lets 002 add its live-camera flow there. iOS flows are unchanged and still required | PASS |
| **VI. No Secrets in the Repository** | No keys, keystores, credentials; secrets from CI stores | Fixture images (including the 50 MP and two-face photos) stay in the private store; models stay gitignored; the recording workflow uses only `FACEBREAK_ASSETS_TOKEN` and uploads only JSON references. The cache prune step uses the job's own `GITHUB_TOKEN` with `actions: write`; no new secret | PASS |
| Tech constraints | Expo + TS strict; Jest + Maestro; no tracking SDKs; on-device inference | No runtime dependency added; `ccacheEnabled` affects only CI test builds (`FACEBREAK_IOS_CCACHE=1`) | PASS |
| Release & migration | App ID, versionCode > 54, staged rollout | Unchanged. The 16 KB check protects the existing Play users who receive the rewrite as an update | PASS |
| Workflow & gates | Constitution Check in plan; merge gates; autopilot; delegated reviews | This section. The gate gains `native-16kb` and `android-16kb`; nothing is weakened. Fixture approval is a delegated review recorded in research.md with `approvedBy: "claude (delegated by tombarreras)"`; fixture images are pushed to a branch of `faces-ml-models` and merged by pull request, never to its main | PASS |

**Result**: no violations. Complexity Tracking is empty.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- the new core modules take bytes and plain objects and return reports; no Node, React Native or Expo
  import (II);
- the registry makes every test-only module and marker checkable in both bundles, so test-only code
  cannot reach production unnoticed (III, release guard);
- census fields and minimums are additions to 001's formats, validated by preflight; references remain
  recorder output only (IV);
- the CI contract keeps every existing job and adds `android-16kb`; `gate` requires it (V, workflow);
- caches hold build outputs only, never the APK, fixtures or models in plaintext (VI; 001 A-51).

Still PASS. Known risks, tracked rather than excepted: the arm64 default references may need the
maintainer's phone if the arm64 CI emulator cannot boot (A-10); the 16 KB lane may report `not-run` if
the image cannot boot on the runner (A-18); SC-007 may need plan B (R-9). Each has a defined honest
outcome (`not-run` or a reported blocker), never a silent pass.

## Project Structure

### Documentation (this feature)

```text
specs/009-foundation-amendments/
├── spec.md
├── plan.md              # this file
├── research.md          # decisions R-1..R-12, assumptions A-1..A-21, delegated reviews
├── data-model.md        # entities and validation rules
├── quickstart.md        # planted-failure and CI validation scenarios
├── contracts/
│   ├── native-16kb.md           # 16 KB check and lane: inputs, rules, report, statuses
│   ├── release-guard.md         # registry format, passes, report, procedure to add a surface
│   ├── golden-amendments.md     # manifest, reference, results and synthetic-list additions; preflight
│   ├── verify-cli-amendments.md # new checks, ciJob, --job, procedure to add a check
│   └── ci-amendments.md         # jobs, caches, keys, save rules, recording workflow, gate
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks; not created here)
```

### Source Code (repository root)

Only files this feature adds (+) or changes (~):

```text
.github/workflows/
├── ci.yml                                  ~ android-16kb job; main-only cache saves; ccache per lock;
│                                             prune step; iOS ccache + CocoaPods cache; Pods cache removed;
│                                             iOS warm mode on push to main; --job per job
└── record-references.yml                   + manual: native recorder on a 4 KB emulator (x86_64 | arm64)

app.config.ts                               ~ ios.ccacheEnabled for test variant when FACEBREAK_IOS_CCACHE=1

e2e/flows/smoke.yaml                        ~ tags: [16kb]

packages/core/src/
├── native/                                 + elf.ts, zip.ts, page-size.ts (16 KB verdicts), report.ts (+ tests)
├── release-guard/                          + registry.ts (schema, coverage, marker rules) (+ tests)
├── golden/
│   ├── schemas.ts                          ~ level 'still'; pipelineExcluded; per-fixture approvedBy;
│   │                                         property; faceCount/faceAreas on outputs and results
│   ├── census.ts                           + faceCensus, isNearTie, isClearMultiFace, topLabelMargin,
│   │                                         e2eSuitable, MIN_PIPELINE_FIXTURES (+ tests)
│   ├── still.ts                            + still-image property rules (+ tests)
│   └── preflight.ts                        ~ minimums, census, near-tie, multi-face, approval, still props
└── verify/check-ids.ts                     ~ single CHECKS list with ciJob; native-16kb, e2e-android-16kb

scripts/
├── verify/
│   ├── README.md                           + how to add a check (FR-031)
│   ├── cli.ts, main.ts                     ~ --job
│   ├── checks/index.ts                     ~ runners for the new checks
│   ├── checks/native-16kb.ts               + APK/AAB + AAR scan, report
│   ├── checks/e2e-device.ts                ~ tag filter; page-size precondition for the 16 KB check
│   ├── checks/golden-preflight.ts          ~ still-image property measurement (sharp)
│   ├── android/native-libs.init.gradle     + facebreakNativeLibs task (resolved AARs)
│   └── release-guard/                      + (moved from checks/release-guard.ts)
│       ├── release-guard.ts                  three passes, report
│       ├── surfaces.json                     the registry
│       └── README.md                         procedure to register a surface (FR-013)
├── fixtures/
│   ├── select.ts                           ~ prefix stripping, eye-colour folder, --models, --census,
│   │                                         per-model minimums, hard failure listing folders
│   ├── generate-synthetic.ts               ~ still/ synthetic images
│   ├── generate-map.ts                     ~ marker constant in generated maps
│   └── still.ts                            + private still images (two-face copy, 50 MP upscale)
├── golden/record.ts, record-from-results.ts ~ census fields
└── ci/
    ├── gate.ts                             ~ android-16kb job
    ├── prune-caches.ts                     + main-only cache pruning (GitHub API)
    └── step-summary.ts                     ~ ccache stats line; 16 KB report line

src/
├── adapters/face-detection/ml-kit-detector.ts ~ detectFaces (all rectangles)
├── testing/golden-runner.ts                ~ census in results; skip excluded and still fixtures;
│                                             FACEBREAK_GOLDEN_RUNNER marker
└── testing/fake-frame-source.ts            (unchanged; first registry entry)

tools/golden-recorder/GoldenReferenceRecorderTest.kt ~ faceCount and faceAreas; skip still level

golden/
├── fixtures.manifest.json                  ~ new pipeline fixtures, multi-face fixture, still entries
└── references/**                           ~ re-recorded pipeline sets with census; new model files

fixtures/synthetic/
├── synthetic.json                          ~ still entries with property
└── still/                                  + exif-1..8.jpg, transparent.png, corrupt.jpg

tests/repo/
├── ci-workflow.test.ts                     ~ no save outside main; 16 KB job; Pods cache gone; --job
└── e2e-flows.test.ts                       ~ smoke tagged 16kb

specs/001-test-ci-foundation/spec.md        ~ dated amendment notes (SC-003, FR-006, FR-007, FR-010)
```

**Structure Decision**: no new top-level folders. Pure rules go into new `packages/core/src/` modules
(native, release-guard) and the existing golden and verify modules; I/O stays in `scripts/`. The release
guard moves into its own `scripts/verify/release-guard/` folder so its registry and procedure sit next
to it (FR-013).

## Implementation notes for tasks

Order that keeps the gate green at each step:
1. Gate extensibility (R-10) first, so every new check below is added the new way.
2. Release guard registry and passes (R-4); register the 001 surfaces; planted failures.
3. 16 KB core parser, `native-16kb` check, Gradle init script; then the `android-16kb` job and flow tag
   (R-1 to R-3). If the current APK fails the check, fix the dependency (for example upgrade the TFLite
   runtime used by react-native-fast-tflite) rather than the check.
4. Caches (R-8, R-9): Android main-only saves and prune; iOS ccache and warm mode; remove the Pods cache.
   Measure 10 PR runs for SC-005/SC-007 within the API budget (one watcher, 2-minute polls).
5. Schemas and preflight additions (census, near-tie, minimums, approval, still level). The rules are
   built and unit-tested first; the commit that makes preflight require them is the one that also adds
   the new fixtures and re-recorded references, so main never sees a failing or weakened preflight.
6. Selector fixes, candidate selection, delegated review (record in research.md), fixture images to a
   `faces-ml-models` branch merged by pull request; still-image generation.
7. Recording: recorder census, `record-references.yml`, x86_64 and arm64 sets (A-10), iOS set from the
   CI run; commit references; preflight green.
8. One-off feature-branch cache cleanup (A-21); 001 spec amendments (FR-041, FR-044) once SC-007 is
   measured.

Delegated reviews and assumptions are recorded in research.md as each step completes.

## Complexity Tracking

No constitution violations, so nothing to justify.
