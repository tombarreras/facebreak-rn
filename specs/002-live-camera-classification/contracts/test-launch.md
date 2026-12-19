# Contract: Test Launch Arguments, Test-Only Surfaces and Flows

Extends 001's [test-build-launch.md](../../001-test-ci-foundation/contracts/test-build-launch.md).
Every argument below is read only in the test and development variants; `parseLaunchArgs` returns the
production defaults in production (FR-040), and the code behind them lives under `src/testing/`, which
production builds replace with `src/testing-stub/`.

## New launch arguments

| Argument | Values | Default | Effect |
|---|---|---|---|
| `fixture` | one fixture ID, or a comma-separated list | - | 001 argument, extended: a list is replayed as one sequence in order (A-16), e.g. `age/pipeline-03,synthetic/gradient` |
| `cameraPermission` | `real` \| `not-asked` \| `granted` \| `denied` \| `permanently-denied` | `granted` with `frameSource=fake`, `real` with `frameSource=camera` | Injected permission state (A-19) |
| `permissionAnswer` | `grant` \| `deny` \| `deny-permanently` | `grant` | What the fake system prompt answers |
| `cameras` | `front,back` \| `front` \| `back` \| `none` | `front,back` with `frameSource=fake`; real devices with `camera` | Injected set of cameras |
| `catalogue` | `default` \| `test` | `default` | `test` = Age + `test-top-label` (unlocked, Age model, top label with %) + `test-locked` (locked) |

`fps` keeps its 1–30 range; live flows pass `fps: "15"` (A-13). The camera defaults to 30 fps (A-41);
the flows keep 15 because they check that results appear, not their rate (SC-002 is a reference-device
check, A-17).
The fake source's lens label is the active lens: it is mirrored like the real front camera when the
active lens is `front` (FR-040 "front/back label").

Invalid values show `frame-source-error` with the argument name, as 001 does for its arguments.

## Test-only surfaces (release guard, 009 FR-007 to FR-013)

Registered in `scripts/verify/release-guard/surfaces.json` in the same change:

| name | requirement | marker | modules (under `src/testing/`) |
|---|---|---|---|
| `fake-camera-environment` | 002 FR-040 | `FACEBREAK_FAKE_CAMERA_ENV` | `fake-camera-environment.ts` (permission fake, camera set, lens label) |
| `fake-preview` | 002 FR-040 | `FACEBREAK_FAKE_PREVIEW` | `fake-preview.tsx` |
| `test-catalogue` | 002 FR-040 | `FACEBREAK_TEST_CATALOGUE` | `test-catalogue.ts` (test catalogue, premium entry double) |
| `test-diagnostics` | 002 FR-040 | `FACEBREAK_TEST_DIAGNOSTICS` | `test-diagnostics.tsx` |

Each has a stub with the same exports in `src/testing-stub/`: the environment stub returns the real
adapters, the preview and diagnostics stubs render `null`, the catalogue stub returns
`CATALOGUE_002` and no premium double.

## Maestro flows (`e2e/flows/`, research A-18)

All launch the `.test` app with `frameSource: fake`. Waits ≤ 60 s each; the harness enforces 3 min
(Android) / 6 min (iOS) per flow.

### `live-age.yaml` (US1, US5, US6; tag `16kb`, FR-038, SC-008)

1. `launchApp` `clearState`, `fixture: age/pipeline-03`, `fps: "15"`.
2. `extendedWaitUntil` `live-result` visible, text matches `Apparent age.*`, timeout 30000 after
   `main-screen` is visible; assert `face-box` visible; copy `first-result-ms` and assert it is
   < 5000 (SC-001 CI bound: first face frame to first result). Maestro shortens a wait by the time
   since its last interaction, so a 5000 ms wait failed with the result on screen (005 research A-36).
3. Copy `live-result` text; assert the accessibility label of `live-result` contains it (US5).
4. `setOrientation: LANDSCAPE_LEFT` → assert `live-result` and `face-box` visible within 1 s → back to
   `PORTRAIT` → same (US6).
5. `launchApp` (no clearState) with `fixture: age/pipeline-03` followed by `synthetic/gradient` ten
   times (5 s of no-face frames), `loop: "false"`, `fps: "2"` → wait for `no-face` → assert
   `face-box` and `live-result` not visible (US1 AC3, US5 AC3). The no-face frame is repeated because
   the first face frame (cold model load) can outlast one 500 ms interval and frames arriving
   meanwhile are dropped (FR-015); a single trailing no-face frame was dropped in CI.

### `live-permission.yaml` (US2, US4 AC4)

1. `cameraPermission: not-asked`, `permissionAnswer: grant` → `permission-explanation` visible → tap
   `permission-continue` → `live-result` visible.
2. `cameraPermission: denied` → `permission-denied` and `permission-ask-again` visible;
   `switch-lens` not visible.
3. `cameraPermission: permanently-denied` → `permission-blocked`, `permission-open-settings` visible.
4. `cameras: none` → `no-camera` visible; `permission-explanation` not visible.

### `live-controls.yaml` (US3, US4)

1. `catalogue: test`, `fixture: age/pipeline-03`, `fps: "15"` → tap `classifier-picker` → assert
   `classifier-option-age` selected → tap `classifier-option-test-locked` → assert
   `premium-requests` text `1` and `classifier-picker` label still contains "Age".
2. `cameras: front,back` → `switch-lens` visible, `active-lens` = `front` → tap `switch-lens` →
   `active-lens` = `back` and `live-result` visible again.

### `live-offline.yaml` (SC-009, FR-021; research A-42)

1. `launchApp` `clearState`, `fixture: age/pipeline-03`, `fps: "15"` → `main-screen` visible.
2. Android only: `setAirplaneMode: enabled`; relaunch with the same arguments so the session starts
   offline.
3. `live-result` matching `Apparent age.*` and `face-box` visible.
4. `onFlowComplete` (Android): `setAirplaneMode: disabled`, also when a step fails. Maestro cannot
   switch the iOS simulator offline; there the flow runs with the network on.

001's `smoke.yaml`, `fake-sequence.yaml` and `missing-fixture.yaml` keep passing unchanged: their
fixtures have no face, so the live screen shows the no-face state while the diagnostics strip shows
the frame count.
