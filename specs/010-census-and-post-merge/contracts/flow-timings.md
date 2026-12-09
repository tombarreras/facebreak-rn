# Contract: E2E flow attempt timings and the iOS ceiling

Delivers this spec's US4, FR-007 and SC-005. Decisions: [research.md](../research.md) R-5, A-12, A-13.
Entity: [data-model.md](../data-model.md) "Flow attempt timing".

## Recording (every platform, every run)

- `runFlow` (`scripts/verify/e2e/maestro-runner.ts`) measures each attempt: `startedAt` before
  `maestro test` starts, `durationMs` when it ends (including a harness timeout), `status`.
- `phases` comes from the attempt's Maestro command metadata (`<attemptDir>/commands-*.json`), parsed by
  the pure core function `flowPhases(commands)` in `packages/core/src/verify/flow-timings.ts`:
  - `driverMs`: process start to the first command's start;
  - `launchMs`: the first `launchApp` command's duration (includes `clearState`);
  - `coldStartMs`: the first wait whose selector is the id `main-screen` (or the first wait for any
    element when there is none);
  - `restMs`: `durationMs` minus the three above, never negative.
  Unreadable or absent metadata: `phases` omitted, `durationMs` still recorded (A-12).
- `createE2eCheck` writes `artifacts/e2e/<dir>/timings.json`:
  ```json
  { "platform": "ios", "limitMs": 360000, "flows": [ { "flow": "smoke", "attempts": [ { "attempt": 1, "startedAt": "…", "durationMs": 142000, "status": "pass", "phases": { "driverMs": 61000, "launchMs": 38000, "coldStartMs": 40000, "restMs": 3000 } } ] } ] }
  ```
  The file is inside the existing `verify-<job>` artifact; no new artifact.
- `scripts/ci/step-summary.ts` adds one line per E2E check: `iOS flows: 3 flows, 3 attempts, longest
  2 min 22 s, all under 3 min: yes`.

## Reductions (iOS only)

Tried in the order of research R-5 (driver kept between flows; one warm-up launch after install; data
container clearing instead of a reinstall; cold-start cause). Each one:
- changes only the harness (`scripts/verify/device/ios*.ts`, `maestro-runner.ts`) except option c, which
  also moves `clearState` under `runFlow: when: platform: Android` in the flows;
- keeps every flow's own waits and assertions unchanged;
- is recorded in 009 research with the before and after timings of at least one run, and is reverted if
  it does not reduce the attempt time.

Option c's guarantee, asserted by `tests/repo/e2e-flows.test.ts`: every flow clears app state before its
first launch on Android (the `clearState` step) and on iOS (the harness's data-container reset, asserted
in `scripts/verify/device/ios.test.ts`).

## Ceiling decision

| Over the 10 counted runs (FR-006) | `IOS_FLOW_TIMEOUT_MS` | 001 FR-016 |
|-----------------------------------|-----------------------|------------|
| every iOS attempt `durationMs < 180000` | `3 * 60_000` (same as Android) | dated note: iOS ceiling back to 3 minutes, citing the runs |
| otherwise | stays `6 * 60_000` | dated note: stays 6 minutes, longest attempt and the main phase recorded |

Android's `FLOW_TIMEOUT_MS` (3 minutes) and the flows' in-flow waits do not change in either case. The
unit test in `scripts/verify/e2e/maestro-runner.test.ts` that pins the iOS ceiling is updated only by the
change that applies this table.
