# Contract: Test Launch Arguments, Surfaces, Checks and Maestro Flows

Extends 002–004's `contracts/test-launch.md`. Arguments are read only in test and development
variants; code lives under `src/testing/` with a stub in `src/testing-stub/`.

## New launch argument

| Argument | Values | Default | Effect |
|---|---|---|---|
| `shareScript` | comma-separated steps: `complete`, `cancel`, `fail`, `compose-fail` | unset (real share sheet) | Each Share tap consumes one step; an exhausted script answers `complete` (research A-24). Invalid → `frame-source-error` naming the argument |

## Test-only surface (release guard; FR-028)

| name | requirement | marker | modules (under `src/testing/`) |
|---|---|---|---|
| `recording-share-target` | 005 FR-024, FR-028 | `FACEBREAK_RECORDING_SHARE_TARGET` | `recording-share-target.ts`, `share-test-diagnostics.tsx` |

Registered in `scripts/verify/release-guard/surfaces.json` in the same change; stubs: the target stub
re-exports the system target, the diagnostics stub renders `null`. `tests/repo/testing-stubs.test.ts`
covers the pair.

## Share diagnostics (test builds)

| testID | Text |
|---|---|
| `share-count` | hand-offs recorded by the fake |
| `share-attachments` | `images=<n> texts=<n>` of the last request (expected `images=1 texts=0`) |
| `share-outcome` | `completed`, `cancelled`, `failed` or `none` |
| `share-files` | files in `cache/share` |
| `share-frame-match` | live: `yes` when the composed snapshot's frame sequence equals the frame displayed at the tap; still: `n/a` |
| `share-interactions` | `nonClassifierInteraction` calls (A-17) |
| `share-last-ms` | tap → hand-off, ms (SC-001 CI bound) |

## Verify additions

| Check | What fails it |
|---|---|
| `golden-share-android` / `golden-share-ios` (device lanes, `goldenLevel: share`) | a case missing a reference, a dimension mismatch, > 1 % pixels differing by > 24, or EXIF/GPS/XMP in a JPEG (research §12) |
| `tests/repo/share-privacy.test.ts` | research §11 patterns in share code |
| release guard | `FACEBREAK_RECORDING_SHARE_TARGET` in a production bundle |
| `permissions` (004) | unchanged; must stay green with `expo-sharing` (no permission added) |

`npm run golden:record-share -- --from <dir>` writes `golden/references/share/<platform>/<case>.png`.

## Maestro flows (`e2e/flows/`)

All: `.test` app, `frameSource: fake`, `clearState` on the first launch, waits ≤ 60 s, per-flow
budget 3 min Android / 6 min iOS. The real share sheet is never opened.

### `share-still.yaml` (US1, FR-020, FR-022)
`fixture: age/pipeline-03`, `stillLibrary: age/pipeline-04`, `shareScript: "complete,cancel"` →
`bar-gallery` → `still-result` matches `Apparent age.*` → `bar-share` enabled → tap → `share-count`
= 1, `share-attachments` = `images=1 texts=0`, `share-outcome` = `completed`, `share-files` = 1,
`share-interactions` = 1, `still-result` still visible, `share-last-ms` < 3000 → tap `bar-share`
(cancel) → `share-outcome` = `cancelled`, `share-failed` not visible, `still-result` unchanged,
`share-files` = 1.

### `share-live.yaml` (US2, SC-002)
`fixture: <a face sequence whose result changes between frames>` *(chosen by
`golden:e2e-fixtures` from the census; delegated review in implement)*, `fps: "15"` (`"2"` on iOS, 010 A-53),
`shareScript: complete` → `live-result` visible → tap `bar-share` → `share-count` = 1,
`share-frame-match` = `yes`, `live-result` visible again within 5 s (classification continues).

### `share-availability.yaml` (US3, SC-006)
1. `cameraPermission: denied` → `bar-share` not visible; `stillLibrary: age/pipeline-04` → Gallery →
   `bar-share` visible and enabled on the still screen.
2. Relaunch `fixture: synthetic/gradient` (no face), `shareScript: complete` → `no-face`
   visible → `bar-share` visible, `enabled: false` → tap → `share-count` = 0.
3. `stillLibrary: synthetic/checkerboard` → Gallery → `still-no-face` → `bar-share` disabled → tap →
   `share-count` = 0.

### `share-failure.yaml` (US4)
`fixture: age/pipeline-03`, `shareScript: "fail,compose-fail,complete"` → result → tap `bar-share` →
`share-failed` visible ("Failed to share image"), `live-result` visible, `share-files` = 0 → wait
for the banner to go → tap → `share-failed` visible, `share-files` = 0 → tap → `share-outcome` =
`completed`, `share-files` = 1, `share-failed` not visible.

## Jest coverage of what Maestro cannot see

- Composition rules and FR-016 for every classifier (contracts/share-core.md).
- Ten consecutive shares → ≤ 1 file at every step (SC-004), controller + fake file system.
- Live pause during the sheet keeps the averaging window (A-13): session test with a fake source.
- Front-camera mirroring of photo and box, text unmirrored: composition test + `live-front-mirrored`
  reference.
