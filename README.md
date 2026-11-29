# FaceBreak (React Native / Expo)

The React Native and Expo rewrite of the FaceBreak Android app. This repository currently holds the
test and CI foundation (feature `001-test-ci-foundation`): the verify gate every later feature is
judged by. Specs, plans and tasks live in [`specs/`](specs/); the rules are in the
[constitution](.specify/memory/constitution.md).

## Layout

| Path | What it is |
|------|------------|
| `app/` | expo-router routes: the placeholder main screen and the golden runner route |
| `src/` | app code: adapters (camera, TFLite, face detection, launch arguments), UI, and `src/testing/` (test-only code, stubbed out of production builds) |
| `packages/core/` | `@facebreak/core`, the platform-free TypeScript core (no React Native, Expo or Node imports) |
| `scripts/` | Node 24 tooling run directly from TypeScript: the verify harness, asset and fixture tools, golden recording, CI helpers |
| `tests/` | repository tests (`tests/repo/`) and the golden input-parity tests (`tests/golden/`) |
| `e2e/flows/` | Maestro flows |
| `golden/` | committed golden files: model lock, fixture manifest, reference outputs |
| `fixtures/synthetic/` | committed synthetic fixtures (no people) for the fake camera |
| `tools/golden-recorder/` | the native instrumentation test that records the golden references |

## Setup

Requirements: Node 24 (`.nvmrc`). For device checks: the Android SDK and Android Studio's JBR (or
Java 17), an emulator or device (set `FACEBREAK_AVD` to an AVD name to have it booted), and
[Maestro 2.12.1](https://docs.maestro.dev/getting-started/installing-maestro). iOS checks need macOS
with Xcode; on other hosts they are reported as `not-run (iOS unavailable on this host)`.

```text
npm ci                  # installs, sets this repository's core.hooksPath to .githooks, writes the asset maps
npm run assets:fetch    # models -> assets/models/, fixture images -> fixtures/private/ (checksum-verified)
```

`assets:fetch` needs read access to the private repository `tombarreras/faces-ml-models`: locally
through `gh auth login`, in CI through the `FACEBREAK_ASSETS_TOKEN` secret. Models and fixture images
are never committed here.

## Verify: what "done" means

```text
npm run verify:fast                          # static checks, unit tests, release guard, secrets, golden preflight
npm run verify                               # everything, including builds, on-device golden tests and Maestro flows
npm run verify -- --only <id>[,<id>...]      # selected checks (never counts as done)
npm run verify -- --platform android|ios     # limit device checks to one platform
```

The checks, statuses, output and exit codes are defined in
[contracts/verify-cli.md](specs/001-test-ci-foundation/contracts/verify-cli.md). Every run writes
`artifacts/verify/summary.json` and one log per check under `artifacts/verify/`. A check is never
reported as `pass` unless it ran and passed; golden checks fail, never skip, when models or fixtures
are missing. `--only` and fast mode print `NOT A COMPLETION GATE`.

A change is done when **both** hold:

1. `npm run verify` (full) prints `RESULT: PASS` locally (iOS rows may be `not-run` on Windows and Linux);
2. the CI `gate` check is green on the pull request. On a draft pull request `gate` covers Android
   only and says `iOS pending: mark ready for review`; mark the PR ready so the iOS job runs.

Only the maintainer merges. Pushes to `main` are rejected by the pre-push hook and by the agent
permission rules in `.claude/settings.json`.

## Golden outputs

Golden tests check every shipped model inside the test build against reference outputs recorded
from the native Android app (top label exact, every score within ±0.02; pipeline level top label).
Formats: [contracts/golden-formats.md](specs/001-test-ci-foundation/contracts/golden-formats.md).

### Regenerating the references (FR-011)

Needs a local checkout of the native `facebreak` project with its models, the Android SDK, and a
running emulator or device.

```text
npm run assets:fetch                                         # the fixtures to record
npm run golden:record -- --native <path to facebreak> [--device <adb serial>]
git diff golden/                                             # review every changed score
```

`golden:record` copies `tools/golden-recorder/GoldenReferenceRecorderTest.kt` into the native
project, runs it there, writes `golden/references/<level>/<Model>.json` and the `sha256` fields of
`golden/models.lock.json`, removes the copied file and prints `git diff --stat golden/`.

Record the default set on an arm64 phone. CI runs on an x86_64 emulator, whose ML Kit face crops
differ, so it also has an x86_64 set of pipeline references (`golden/references/x86_64/`; research
A-49). To record it, temporarily add `x86_64` to the native app's `ndk.abiFilters` (do not commit
that), start an x86_64 emulator, and run
`npm run golden:record -- --native <path to facebreak> --device <emulator serial> --set x86_64`.
It writes only the x86_64 pipeline files and leaves the lock alone.

iOS has no native app to record from, so its pipeline references (`golden/references/ios/`;
research A-50) come from this app's own iOS CI run. Download the run's `verify-ios` artifact
(`gh run download <run id> -n verify-ios -D <dir>`) and run
`npm run golden:record-ios -- --results <dir>/golden/ios/results.json --device "<simulator (iOS version)>"`.

Commit changed references on their own, with a message that says **why** the outputs changed (for
example a new model version or a runtime upgrade), as required by constitution Principle IV. A
reference whose model checksum no longer matches the lock fails `golden-preflight` with
"reference is stale".

### Fixtures and models

- `npm run fixtures:select -- --dataset <dataset root>` chooses the fixtures deterministically and
  writes `golden/fixtures.manifest.json` plus a contact sheet for review
  (`fixtures/private/contact-sheet.png`). The maintainer reviews it and sets `approvedBy`.
- `npm run fixtures:publish -- --repo <local faces-ml-models checkout>` prepares a commit with the
  fixture images in the private repository; the maintainer pushes it and updates
  `source.commit` in `golden/models.lock.json`.
- `npm run assets:lock -- --commit <sha>` rewrites `golden/models.lock.json` from the models at a
  commit of the private repository.

## Fake camera

Test and development builds read launch arguments
([contracts/test-build-launch.md](specs/001-test-ci-foundation/contracts/test-build-launch.md)):
`frameSource=fake fixture=synthetic/gradient` replays a fixture through the same `FrameSource`
interface as the real camera. Production builds contain no fake-source code: `metro.config.js`
replaces `src/testing/` with `src/testing-stub/`, and the `release-guard` check proves it on the
exported production bundles.
