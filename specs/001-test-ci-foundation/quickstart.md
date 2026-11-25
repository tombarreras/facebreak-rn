# Quickstart: Validate the Test & CI Foundation

How to prove that feature 001 works, end to end. Each scenario maps to a user story or
success criterion in [spec.md](spec.md). Formats and outputs are defined in
[contracts/](contracts/); entities in [data-model.md](data-model.md).

## Prerequisites

| Need | Local (Windows) | CI |
|------|-----------------|----|
| Node 24 (`.nvmrc`) | yes | `setup-node` |
| Access to `tombarreras/faces-ml-models` | `gh auth login` (the fetch script uses `gh auth token`) | secret `FACEBREAK_ASSETS_TOKEN` |
| Android SDK + emulator image, Java 17 | Android Studio SDK and JBR; set `FACEBREAK_AVD` to an AVD name | `android-emulator-runner` |
| Maestro 2.12.1 | installed per Maestro docs (needed for full mode only) | installed by the workflow |
| gitleaks 8.30.1 | optional: `node scripts/ci/install-gitleaks.ts` installs it checksum-verified into `node_modules/.cache` (otherwise `secrets` is `not-run`) | downloaded by the workflow |
| macOS + Xcode | not available: iOS checks report `not-run` | `macos-15` runner |

## Setup

```text
npm ci                    # also sets core.hooksPath to .githooks
npm run assets:fetch      # models -> assets/models/, fixtures -> fixtures/private/, all checksum-verified
```

## Scenario 1 - the gate passes on a clean checkout (US1 AC1, SC-003)

```text
npm run verify:fast       # expect RESULT: PASS in under 2 minutes; device checks "not-run (fast mode)"
npm run verify            # expect RESULT: PASS; iOS rows "not-run (iOS unavailable on this host)"
```

## Scenario 2 - every planted failure is caught and named (US1 AC2-AC3, SC-001)

Plant one failure at a time on a throwaway branch, run `npm run verify` (or `verify:fast` for
the first five), confirm the expected row is `FAIL` with the cause, and confirm the other checks
still ran. Revert each one afterwards.

| Plant | Expected failing check and message |
|-------|------------------------------------|
| `const n: number = "x";` in any `.ts` file | `typecheck`: file and line |
| an unused variable in app code | `lint`: rule and file |
| `expect(1).toBe(2)` in a core test | `unit`: test name |
| `import { Platform } from 'react-native'` in a `packages/core` file | `core-boundary`: file and module |
| change a value in the core channel lookup table | `unit` (input hash test) and `golden-android`: model, fixture, diff |
| rename `assets/models/JawModel5.tflite` | `golden-preflight`: "models unavailable ... run npm run assets:fetch" |
| change one byte of a reference's `modelSha256` | `golden-preflight`: "reference is stale ... npm run golden:record" |
| change the smoke flow to wait for testID `no-such-screen` | `e2e-android`: flow, step, artifacts path; fails within 3 minutes |
| remove the `src/testing` alias from `metro.config.js` (or copy the fake source into `src/adapters/`) | `release-guard`: sentinel found in bundle, with the bundle path |

## Scenario 3 - fake camera (US3)

```text
maestro test e2e/flows/smoke.yaml                 # frame-source-id shows synthetic/gradient; frame-count increases
maestro test e2e/flows/fake-sequence.yaml         # synthetic/sequence-3 frames arrive in order, loop=false stops after 3
maestro test e2e/flows/missing-fixture.yaml       # frame-source-error shows "fixture-not-found" and the fixture ID
```

Release check (US3 AC2): `npm run verify -- --only release-guard` passes, and the Jest test that
creates a fake source with variant `production` expects a throw.

## Scenario 4 - golden outputs (US2, SC-002)

```text
npm run verify -- --only golden-preflight,build-android,golden-android
```

Expect `artifacts/golden/android/report.md` to show every model with at least 5 model-level
fixtures passing, and pipeline-level top labels matching.

Regeneration check (US2 AC3), with a native `facebreak` checkout and a device or emulator:

```text
npm run golden:record -- --native C:\projects\tombarreras\facebreak
git diff --stat golden/          # no changes when models are unchanged; readable JSON diffs otherwise
```

## Scenario 5 - CI and protection (US5, SC-004, SC-006)

1. Push a branch with a planted failing unit test and open a PR: `static` and `gate` fail.
2. Fix it: `static` and `android` pass. Mark the PR ready: `ios` runs and `gate` turns green.
3. Download `verify-android` and `verify-ios` from the run: each has screenshots,
   `recording.mp4` and logs for the smoke flow (check it takes under 5 minutes).
4. Commit a file named `test.keystore` on a branch and push: `secrets` fails.
5. The pre-push hook rejects pushes to `main`: proven by the end-to-end case in
   `tests/repo/pre-push.test.ts`, which pushes to a temporary bare repository, never to `origin`
   (research A-35). The agent's permission rules deny `git push origin main` before it runs
   (checked by `tests/repo/claude-settings.test.ts`).

## Scenario 6 - flakiness budget (SC-005)

Run the CI workflow 20 times on one unchanged commit. Before merge, use the feature PR's head
commit and `gh run rerun`; after the maintainer merges, `workflow_dispatch` on `main` also works
(research A-33). Count runs whose
smoke flow is `fail`. At most 1 is allowed. `flaky` results are counted and reported
separately.
