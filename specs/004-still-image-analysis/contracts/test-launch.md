# Contract: Test Launch Arguments, Surfaces, Checks and Maestro Flows

Extends 002's and 003's `contracts/test-launch.md`. Every argument is read only in the test and
development variants (`parseLaunchArgs` returns production defaults in production), and the code
behind it lives under `src/testing/` with a stub in `src/testing-stub/`.

## New launch arguments

| Argument | Values | Default | Effect |
|---|---|---|---|
| `stillLibrary` | comma-separated steps: a fixture ID, `cancel`, `error` | unset (real picker) | Script for Gallery requests (contracts/image-source.md) |
| `stillCapture` | same | unset (real capture UI) | Script for Take Picture requests |
| `stillViewports` | `;`-separated presets `zoom,panX,panY` (numbers; pt) | unset | Renders hidden buttons `still-viewport-<n>` (n from 0) in diagnostics; tapping one dispatches `viewport-set` |

Invalid values show `frame-source-error` naming the argument (001 behaviour). Flows that only use the
still screen still pass `frameSource: fake` and a live fixture, so the live screen behind it never uses
a real camera (Principle V).

## Test-only surfaces (release guard, 009 FR-007 to FR-013; FR-020)

| name | requirement | marker | modules (under `src/testing/`) |
|---|---|---|---|
| `scripted-image-source` | 004 FR-020 | `FACEBREAK_SCRIPTED_IMAGE_SOURCE` | `scripted-image-source.ts` |
| `still-test-controls` | 004 FR-020 | `FACEBREAK_STILL_TEST_CONTROLS` | `still-test-controls.tsx` (viewport presets, still diagnostics) |

Registered in `scripts/verify/release-guard/surfaces.json` in the same change, each with a stub
(`scripted-image-source` stub → the production picker adapter; controls stub → renders `null`).

## Still diagnostics (test builds, `still-test-controls.tsx`)

| testID | Text |
|---|---|
| `still-requests` | `library=<n> camera=<n>` |
| `still-library-writes` | requests asking for a library write, counted at runtime; `0` expected (supporting, research A-42) |
| `still-missing-fixtures` | scripted fixture steps not bundled in this build (research A-41) |
| `still-seq` | latest applied request sequence |
| `still-box-centred` | `yes` when the box centre is within 15 % of the view size from the view centre, else `no` (US3) |
| `still-first-result-ms` | pick-confirmed → first result (SC-001 CI bound) |
| `still-last-result-ms` | gesture end / preset → result (SC-002 CI bound) |
| `still-cache-files` | number of files in `cache/still` + `cache/ImagePicker` (FR-022) |

## Verify checks

| Check | What fails it |
|---|---|
| `permissions` (new, CI device lanes after the build) | Android merged manifest of the test APK declares any of the blocked permissions (contracts/image-source.md); iOS `Info.plist` of the test app has `NSPhotoLibraryUsageDescription` or `NSPhotoLibraryAddUsageDescription` (SC-006) |
| `tests/repo/still-privacy.test.ts` (Jest) | `expo-media-library` in `package.json`; `MediaStore.Images.Media.EXTERNAL_CONTENT_URI`, `MediaStore.insert`, `PHPhotoLibrary`, `UIImageWriteToSavedPhotosAlbum`, `fetch(`/`XMLHttpRequest` in `src/ui/still/`, `src/adapters/still/`, `modules/still-image/` (FR-003, FR-021) |
| release guard | either new marker in a production bundle (FR-020) |
| 16 KB | new native libraries from Reanimated / Gesture Handler not 16 KB-aligned (002 FR-037) |

## Maestro flows (`e2e/flows/`)

All: `.test` app, `frameSource: fake`, `fixture: age/pipeline-03`, `fps: "15"`, `clearState` on the
first launch. Waits ≤ 60 s; 3 min Android / 6 min iOS per flow. Expected first lines marked
*(computed)* come from `npm run golden:e2e-lines` with a still-aware mode (the fixture's full image as
the frame), checked by `tests/repo/e2e-flows.test.ts`.

### `still-gallery.yaml` (US1, SC-001 CI bound, SC-005, FR-005, FR-007, FR-012)
1. `stillLibrary: "age/pipeline-04,cancel,still/exif-6,synthetic/checkerboard,still/corrupt"` → tap
   `bar-gallery` → `still-screen`, `still-image`, `still-face-box`, `bar-live`, `bar-gallery`,
   `bar-take-picture`, `classifier-picker` visible; `still-result` matches `Apparent age.*` within
   5 s; `still-first-result-ms` < 5000.
2. Tap `bar-gallery` (script: `cancel`) → same result still visible, `still-seq` unchanged (US1 AC4).
3. Tap `bar-gallery` (`still/exif-6`) → image visible, `still-no-face` visible (synthetic arrow, no
   face); the upright check is in Jest (SC-005, below).
4. Tap `bar-gallery` (`synthetic/checkerboard`) → `still-no-face` visible, `still-face-box` not visible
   (US1 AC6).
5. Tap `bar-gallery` (`still/corrupt`) → `still-open-failed` visible, image kept (FR-007) → dismiss.
6. Tap `bar-live` → `live-preview` visible, `live-result` visible (US1 AC8); `still-cache-files` = 0.
7. Relaunch with `stillLibrary: "cancel"` → tap `bar-gallery` → `live-preview` visible (US1 AC3).

### `still-capture.yaml` (US2, SC-006)
`stillCapture: "emotions/pipeline-03,cancel"` → choose Emotions → tap `bar-take-picture` →
`still-result` has two lines matching `.+ \(\d+%\)` *(any label, research A-CI-2)* →
`still-library-writes` = `0`, `still-requests` = `library=0 camera=1`. Relaunch with
`cameras: none` → open the still screen through Gallery (`stillLibrary: age/pipeline-04`) →
`bar-take-picture` not visible, Gallery works (US2 AC4). Relaunch with `cameraPermission: denied` →
Gallery → tap `bar-take-picture` → 002's denied screen visible → `still-permission-close` → image and
result still visible (US2 AC5, A-12).

### `still-zoom.yaml` (US3, SC-002 CI bound, FR-016)
`stillLibrary: still/two-faces`, `stillViewports: "<preset onto the second face>;0.1,0,0;10,4000,0"`
*(preset computed from the fixture's census by `golden:e2e-fixtures`)* → `still-face-box` visible,
`still-box-centred` = `no` → `swipe` across the image (one finger) → `still-seq` increases, result
visible → tap `still-viewport-0` → within 3 s `still-box-centred` = `yes` and `still-result` visible
(the second face) → tap `still-viewport-1` (zoom 0.1) → a result or `still-no-face` within 3 s → tap
`still-viewport-2` (panned fully off) → `still-no-face` visible (A-3).

### `still-reclassify.yaml` (US4)
`stillLibrary: hair-color/pipeline-01` → choose Hair Color → `still-result` matches the Hair Color
pattern → choose Gender → `still-result` has `Female (`/`Male (` lines → back on live, `classifier-picker`
label contains "Gender" (FR-018) → with `entitlement: free`, Gallery again, choose Ancestry →
`premium-requests` = `1`, `still-result` still the Gender result. (The Settings return step is added by
007, A-16.)

### `still-survival.yaml` (US5, FR-019, FR-022)
`stillLibrary: age/pipeline-04`, `stillViewports: "2,0,0"` → tap `still-viewport-0` → result →
`pressKey: Home` → `launchApp` without `clearState` and without `stopApp` → `still-screen` visible with
`still-result` and `still-seq` unchanged → `setOrientation: LANDSCAPE_LEFT` → `still-result` visible
within 3 s → `PORTRAIT` → `bar-live` → Gallery with `cancel` → `live-preview` (US5 AC4). Then
`stopApp` + `launchApp` (process ended) → `live-preview` visible and `still-cache-files` = `0` after
opening and cancelling Gallery (US5 AC3).

### `still-large.yaml` (SC-004 CI part, A-22; Android and iOS, tag `large`)
`stillLibrary: "still/50mp,still/50mp,still/50mp,still/50mp,still/50mp"` → five times: tap
`bar-gallery`, wait `still-result` or `still-no-face` (≤ 20 s) → no crash, `bar-live` → `live-preview`.
Runs only where the private `still/50mp` fixture is bundled (CI with `FACEBREAK_ASSETS_TOKEN`); skipped
with a recorded reason otherwise, as 001's private-fixture flows are. The skip is decided by
`still-missing-fixtures` (not `0`), never by `still-open-failed`: with the fixture bundled, a failed load
fails the flow (research A-41).

## Jest coverage of what Maestro cannot see

- SC-005: `tests/golden/still-orientation.test.ts` decodes `still/exif-1`…`exif-8` with `sharp`
  `.rotate()` (EXIF-aware) and checks the module mock's orientation table and the Android/iOS
  orientation matrix table in `modules/still-image` match the upright reference pixels; a CI device
  step (`golden-device` still mode) runs `prepareImage` on all eight files on each platform and
  compares a 16 × 16 thumbnail of each with `exif-1`'s (max channel difference ≤ 24).
- US3 AC3/AC4: plan + reference renderer tests (contracts/still-core.md).
- FR-022 sweep, FR-026 announcements, FR-017 stale results: reducer and app tests.
