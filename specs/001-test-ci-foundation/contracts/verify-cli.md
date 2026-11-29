# Contract: Verify Command

The one command that decides "done" (FR-017 - FR-019, US1).

## Invocation

```text
npm run verify              # full mode: every check, including device checks
npm run verify:fast         # fast mode: no device checks (golden on-device, e2e)
npm run verify -- --only <id>[,<id>...]     # run selected checks (never counts as "done")
npm run verify -- --platform android|ios    # limit device checks to one platform
```

Environment variables read: `APP_VARIANT` (forced to `test` for device builds),
`FACEBREAK_ASSETS_TOKEN`, `FACEBREAK_AVD`, `ANDROID_HOME`, `JAVA_HOME`, `CI`.

## Checks, in run order

| ID | Mode | What it runs | Depends on |
|----|------|--------------|------------|
| `typecheck` | fast, full | `tsc -b` over the app and `packages/core` | - |
| `lint` | fast, full | `eslint . --max-warnings 0` | - |
| `core-boundary` | fast, full | `depcruise packages/core` with `.dependency-cruiser.cjs` | - |
| `unit` | fast, full | `jest --selectProjects core app tooling` (includes the core golden comparator and preprocessing tests) | - |
| `release-guard` | fast, full | production `expo export`; fails if the bundle has the fake-source sentinel or fixture assets | - |
| `secrets` | fast, full | `gitleaks` on the PR commits and the working tree | - |
| `golden-preflight` | fast, full | models, fixtures and references present; checksums match the lock and manifest; references not stale | - |
| `build-android` | full | prebuild + Gradle build of the test variant | - |
| `golden-android` | full | on-device golden run, model and pipeline level, then compare | `golden-preflight`, `build-android` |
| `e2e-android` | full | Maestro flows in `e2e/flows/` | `build-android` |
| `build-ios` | full (macOS only) | prebuild + `xcodebuild` simulator build of the test variant | - |
| `golden-ios` | full (macOS only) | as Android | `golden-preflight`, `build-ios` |
| `e2e-ios` | full (macOS only) | as Android | `build-ios` |

Independent checks always run, even after an earlier failure (US1 AC3). A check whose
prerequisite failed is reported as `fail` with `blockedBy` set.

## Statuses

| Status | Meaning | Fails the exit code |
|--------|---------|---------------------|
| `pass` | Passed on the first attempt | no |
| `fail` | Failed, timed out, or blocked by a failed prerequisite | **yes** |
| `flaky` | Failed and then passed on the one allowed retry (device checks only) | no, but always listed |
| `not-run` | Not run, with a stated reason: `fast mode`, `iOS unavailable on this host`, `gitleaks not installed` | no |

A missing tool that the full mode needs on this host (Maestro, Android SDK, Java) is `fail`,
not `not-run`. iOS checks on a non-macOS host are `not-run` with the reason
`iOS unavailable on this host`, never `pass` (FR-019).

## Output

Standard output ends with a summary table, one row per check, then the overall result:

```text
FaceBreak verify (full) - windows, iOS unavailable on this host

  CHECK              STATUS    TIME    DETAILS
  typecheck          pass      14s
  lint               pass       9s
  core-boundary      FAIL       2s     packages/core/src/frames/frame.ts imports "react-native"
                                       -> artifacts/verify/core-boundary.log
  unit               pass      21s
  release-guard      pass      48s
  secrets            not-run           gitleaks not installed
  golden-preflight   pass       1s
  build-android      pass     4m12s
  golden-android     FAIL     2m03s    CharacterFlawsModel3 character-flaws/model-03: score Vain 0.4140 vs 0.4609 (diff 0.0469 > 0.02)
                                       -> artifacts/golden/android/report.md
  e2e-android        flaky    1m40s    smoke.yaml passed on retry 2/2 -> artifacts/e2e/android/smoke/
  build-ios          not-run           iOS unavailable on this host
  golden-ios         not-run           iOS unavailable on this host
  e2e-ios            not-run           iOS unavailable on this host

RESULT: FAIL (2 failed, 1 flaky, 4 not run)
```

Each failing row names the check, the first failing item (test name, file, fixture or flow)
and the path to the full details (FR-018).

Files written (directory `artifacts/`, gitignored):
- `artifacts/verify/summary.json` - a `VerifyRun` ([data-model.md](../data-model.md));
- `artifacts/verify/<check>.log` - full output of each check;
- `artifacts/verify/junit/*.xml` - Jest results;
- `artifacts/golden/<platform>/results.json`, `report.md`, `report.json`;
- `artifacts/e2e/<platform>/<flow>/attempt-<n>/` - screenshots, `recording.mp4`, `device.log`,
  Maestro output.

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | No check has status `fail` |
| 1 | At least one check has status `fail` |
| 2 | The verify command itself could not run (bad arguments, crashed harness) |

## Guarantees

- No check is ever reported as `pass` unless it ran and passed.
- Golden checks never skip because models or fixtures are missing; they fail (FR-012).
- `--only` and `verify:fast` print `NOT A COMPLETION GATE` under the result line.
