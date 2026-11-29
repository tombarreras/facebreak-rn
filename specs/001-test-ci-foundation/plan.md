# Implementation Plan: Test & CI Foundation

**Branch**: `001-test-ci-foundation` | **Date**: 2026-11-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-test-ci-foundation/spec.md`

## Summary

Build the verification gate that every later FaceBreak feature is judged by, before any
user-facing feature exists:
- an Expo SDK 58 / React Native 0.88 app skeleton with a placeholder main screen;
- a platform-free core package (`@facebreak/core`) with automated enforcement of that rule;
- one `FrameSource` interface with a real camera (VisionCamera) and a fake source that replays
  fixtures, which release builds cannot contain;
- golden-output tests that run every model inside the test build on Android and iOS and compare
  the results with references recorded from the native Android app;
- Maestro smoke flows with screen recordings;
- one `npm run verify` command with a fast mode;
- GitHub Actions CI with a single `gate` check, a secrets scan, and agent-side protection of
  `main`.

The technical approach and every assumption are in [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 LTS for tooling and scripts
(native type stripping, no `tsx`); Kotlin only for the reference recorder test that runs inside
the native Android project.

**Primary Dependencies**: Expo SDK 58 (`expo` 58.0.26), React Native 0.88.1, React 19.3.0,
react-native-fast-tflite 3.0.1, react-native-vision-camera 5.2.4,
@react-native-ml-kit/face-detection 2.0.1, react-native-launch-arguments 4.1.1, fast-png 8.0.0.
Full pinned list: [research.md §1](research.md#1-pinned-toolchain).

**Storage**: committed JSON files (`golden/`); gitignored private assets (`assets/models/`,
`fixtures/private/`) fetched from `tombarreras/faces-ml-models`; run artifacts in `artifacts/`.

**Testing**: Jest 30.5.2 (projects `core` in Node and `app` with `jest-expo`), Maestro 2.12.1
for e2e, an on-device golden runner, ESLint 10, dependency-cruiser 18.9.0, gitleaks 8.30.1.

**Target Platform**: Android (minimum SDK = Expo 58's default; CI emulator API 35) and iOS
(Expo 58's minimum; CI simulator on macos-26). The dev machine is Windows: iOS runs only in CI.

**Project Type**: mobile app (Expo, Continuous Native Generation) plus a pure TypeScript library
in an npm workspace.

**Performance Goals**: fast verify < 2 min on a typical dev machine; each CI job < 30 min and the full CI gate < 45 min
per PR (SC-003); e2e flows fail within 3 min (FR-016).

**Constraints**: no secrets, model files or fixture images in the repo (Principle VI, FR-007,
FR-013); fake camera absent from release (FR-006); GitHub Free (no branch protection, 2,000
Actions minutes with macOS counted 10x, 500 MB artifact storage); smoke flow false-failure rate
≤ 1 in 20 (SC-005).

**Scale/Scope**: 14 models; ≥ 5 model-level fixtures per model (≥ 70) and up to 3 pipeline
fixtures per model; 1 smoke flow plus 2 fake-camera flows; 1 developer; 3 CI jobs plus the gate.

No NEEDS CLARIFICATION remains. Every open point was settled by an assumption in
[research.md](research.md) (A-1 to A-25; A-26 to A-35 were added during task generation and
analysis).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, then plan and tasks, before production code; behaviour changes update the spec first | `spec.md` is done and validated (`checklists/requirements.md`). This plan adds no behaviour beyond the spec. Where the plan interprets the spec (golden tests as device checks, A-4; all scores compared, A-11), it is recorded as an assumption, and changes to the spec go through an amendment | PASS |
| **II. Pure TypeScript Core** | Logic in a pure TS core; no RN, Expo or native imports; runs under Jest in Node; thin adapters; every core module tested | `packages/core` holds the frame types, preprocessing, crop geometry, label parsing, golden comparator, checksum and manifest validation, and verify summary formatting. Enforced by the `core-boundary` dependency-cruiser check, ESLint, a Node-only Jest project and a `types: []` tsconfig (research §8). Adapters (camera, TFLite, face detection, file access) only move data. Each core module has a `*.test.ts` | PASS |
| **III. Injectable Camera Pipeline** | Frames can be injected through the same interface as the real camera; camera features testable without a camera | One `FrameSource` interface with `CameraFrameSource` and `FakeFrameSource` ([contracts/frame-source.md](contracts/frame-source.md)), chosen by launch arguments ([contracts/test-build-launch.md](contracts/test-build-launch.md)). The smoke flow runs on the fake source on both platforms | PASS |
| **IV. Golden-Output Model Tests** | Every shipped model has golden tests with a stated tolerance; they must pass before model or inference changes merge; intentional changes are called out | All 14 models, ≥ 5 held-out fixtures each, top label exact and ±0.02 scores, plus pipeline level ([contracts/golden-formats.md](contracts/golden-formats.md)). The golden checks are part of every CI run (stricter than "when the change touches models"). References are diffable JSON, regenerated by a documented command, with model checksums that detect stale references | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow; flows use the fake camera; done only when flows pass on iOS and Android | This feature has no user-facing behaviour, but it delivers the smoke flow and fake-camera flows on both platforms, run by CI on Linux (Android) and macOS (iOS). Local Windows runs report iOS as `not-run`, never `pass`, and "done" also requires CI (spec assumption) | PASS |
| **VI. No Secrets in the Repository** | No keys, keystores, profiles, credentials or `.env*`; secrets from env or CI stores | `.gitignore` already covers signing files and `.env*`, and gains `*.tflite` and the private asset folders. gitleaks with path rules runs in CI and in verify. The only secret is `FACEBREAK_ASSETS_TOKEN` in GitHub Actions secrets. No signing material is needed (debug-signed test builds, unsigned simulator builds) | PASS |
| Tech constraints | Expo + TS strict; shared interface over platform code; on-device TFLite; Jest + Maestro; no analytics or tracking SDKs | Expo 58, TS strict, `FrameSource` and TFLite adapters behind core interfaces, on-device inference through `react-native-fast-tflite`. No analytics, ads or tracking dependency is added. ML Kit face detection runs on device and sends no images | PASS |
| Release & migration | Android app ID `com.thomasjbarrerasconsulting.faces`; versionCode > 54 | The production variant uses that ID. `app.config.ts` sets `android.versionCode` to 55 as a floor, enforced by a Jest test on the config. Test and development variants use `.test` and `.dev` suffixes (A-1) | PASS |
| Workflow & gates | Plan has a Constitution Check; merge gates: typecheck, lint, Jest, golden, Maestro | This section. The verify command and the CI `gate` job run exactly these gates, plus the boundary, release-guard and secrets checks | PASS |

**Result**: no violations. Complexity Tracking is empty.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- the core exports only plain types and functions; the file system, launch arguments, TFLite and
  ML Kit stay in `src/adapters/` or `src/testing/` (II);
- the fake-source code exists only under `src/testing/`, aliased to a stub in production, and
  the bundle is checked (III, FR-006);
- references are committed text with model checksums; images and models stay private (IV, VI);
- the protection of `main` (deny rules and pre-push hook) adds no secrets (VI).

Still PASS. One known risk is tracked, not an exception: ML Kit on the iOS simulator (A-13).
If it happens, iOS pipeline-level golden reports `not-run` with a reason, never `pass`, and the
spec is amended. Model-level golden still runs on iOS.

## Project Structure

### Documentation (this feature)

```text
specs/001-test-ci-foundation/
├── spec.md
├── plan.md              # this file
├── research.md          # Phase 0: decisions and assumptions A-1..A-25
├── data-model.md        # Phase 1: entities and rules
├── quickstart.md        # Phase 1: validation scenarios
├── contracts/
│   ├── verify-cli.md        # verify command: checks, statuses, output, exit codes
│   ├── frame-source.md      # FrameSource / Frame TypeScript contract
│   ├── test-build-launch.md # launch arguments and stable testIDs
│   ├── golden-formats.md    # lock, manifest, references, results, report
│   └── ci-gate.md           # workflow jobs, artifacts, secrets, main protection
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
app.config.ts                  # variants (development | test | production), IDs, plugins, versionCode floor
metro.config.js                # tflite asset ext; production alias src/testing -> src/testing-stub
babel.config.js
eslint.config.mjs              # flat config, eslint-config-expo, core import restrictions
.dependency-cruiser.cjs        # core-boundary rules
jest.config.ts                 # projects: core (node), app (jest-expo)
tsconfig.json / tsconfig.base.json
package.json                   # workspaces: ["packages/*"]; scripts: verify, verify:fast, assets:fetch,
                               #   fixtures:select, fixtures:publish, golden:record, prepare
.nvmrc
.gitleaks.toml
.githooks/pre-push
.claude/settings.json          # permission deny rules (FR-021)
.github/workflows/ci.yml

app/                           # expo-router routes
├── _layout.tsx
├── index.tsx                  # placeholder main screen (testID main-screen, frame-source-id, frame-count)
└── golden.tsx                 # golden runner route (test/dev only; guarded by variant)

src/
├── adapters/
│   ├── camera/camera-frame-source.ts      # VisionCamera -> Frame
│   ├── tflite/tflite-runner.ts            # react-native-fast-tflite
│   ├── face-detection/ml-kit-detector.ts  # @react-native-ml-kit/face-detection
│   ├── files/                             # expo-file-system / expo-asset helpers
│   ├── launch-args.ts                     # react-native-launch-arguments -> typed config
│   └── frame-source-factory.ts
├── testing/                   # never in production bundles
│   ├── fake-frame-source.ts   # contains FACEBREAK_FAKE_FRAME_SOURCE sentinel
│   ├── fixtures.generated.ts  # generated require() map (gitignored)
│   └── golden-runner.ts
├── testing-stub/              # production replacements that throw (one per imported src/testing module, A-34)
└── ui/                        # placeholder and error screens

packages/core/
├── package.json               # @facebreak/core: no RN or Expo dependencies
├── tsconfig.json              # lib ES2023, types []
└── src/
    ├── frames/                # Frame, FrameSource, config, assertFrameSourceAllowed
    ├── image/                 # PNG decode wrapper (fast-png), RGBA helpers, nearest resize
    ├── models/                # MODEL_NAMES, crop modes, labels.txt extraction, input tensor (LUT)
    ├── geometry/              # port of FaceBoundingBoxExpander / BitmapCropper
    ├── golden/                # manifest/lock/reference schemas, comparator, report
    └── verify/                # check status model, summary formatting

scripts/
├── verify/                    # verify harness (Node 24 .ts): checks, device control, recording
├── assets/fetch.ts            # private repo download + checksum
├── fixtures/                  # select.ts, publish.ts, generate-synthetic.ts
└── golden/record.ts           # runs the native recorder

tools/golden-recorder/
└── GoldenReferenceRecorderTest.kt   # copied into the native facebreak project at record time

e2e/flows/
├── smoke.yaml
├── fake-sequence.yaml
└── missing-fixture.yaml

golden/
├── models.lock.json
├── fixtures.manifest.json
└── references/{model,pipeline}/<Model>.json

fixtures/
├── synthetic/                 # committed, generated, no people
└── private/                   # gitignored (face fixtures)

assets/models/                 # gitignored (*.tflite)
artifacts/                     # gitignored (verify output)
```

**Structure Decision**: a single Expo app at the root with `expo-router`, plus the
`packages/core` workspace package for all platform-free logic (research §2). `android/` and
`ios/` are generated by `expo prebuild` and gitignored. Test-only code is isolated in
`src/testing/` so one Metro alias removes it from production bundles. Tooling scripts are
TypeScript run by Node 24 directly.

## Implementation notes for tasks

Order that keeps the gate useful from the first commit:
1. Skeleton, workspace, TypeScript, ESLint, Jest projects, `core-boundary`, `.gitignore`
   additions, pre-push hook, `.claude/settings.json` deny rules.
2. Verify harness with the fast checks, then `release-guard` and `secrets`.
3. Core frame types; fake source; synthetic fixtures; main and error screens; launch arguments.
4. Android test-variant build, Maestro smoke flow, recording and timeouts in the harness.
5. CI `static` and `android` jobs, artifacts, `gate`.
6. Core preprocessing, geometry, labels and comparator; assets fetch; fixture selection
   (maintainer approval, A-8); recorder; references; golden runner; `golden-android`.
7. iOS build, `golden-ios`, `e2e-ios`, CI `ios` job.
8. Planted-failure tests from [quickstart.md](quickstart.md) scenario 2, run once and recorded.

Maintainer touchpoints (not blockers for planning): approve the fixture selection, push the
fixture commit to `faces-ml-models`, and create the `FACEBREAK_ASSETS_TOKEN` secret
(research A-8, A-14).

## Complexity Tracking

No constitution violations, so nothing to justify.
