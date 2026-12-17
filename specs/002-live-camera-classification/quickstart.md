# Quickstart: Validating Live Camera Classification

How to prove the feature works. Contracts: [live-pipeline.md](contracts/live-pipeline.md),
[live-screen.md](contracts/live-screen.md), [catalogue.md](contracts/catalogue.md),
[face-detector-module.md](contracts/face-detector-module.md), [test-launch.md](contracts/test-launch.md).

## Prerequisites

- Node 24 (`.nvmrc`), `npm ci`.
- Private assets for device runs: `npm run assets:fetch` (needs `FACEBREAK_ASSETS_TOKEN`; CI has it).
- Android builds and emulators, and all iOS builds and simulators, run in CI (the dev machine is
  Windows). Locally, the fast checks run without a device.

## 1. Fast checks (local, no device)

```sh
npm run verify:fast
```

Expected: `typecheck`, `lint`, `core-boundary`, `unit`, `secrets` and `release-guard` pass.
`unit` includes:
- `packages/core/src/live/*.test.ts`: face selection, throttle, frame dropping, averaging, every reset
  reason (SC-005), Age display rule, error state, announcement gate (SC-006 limit), screen reducer
  (every US2/US4 branch), bottom-bar entries, coordinate mapping and mirroring;
- `src/ui/live/*.test.tsx`: the live screen with a fake source, fake detector and fake model runner
  (box and result appear; multi-face picks the largest; no-face clears; picker; lens switch; AppState
  stop and restart; permission screens);
- `src/testing/golden-runner.test.ts`: the runner uses `selectFace` (FR-041).

Spot checks:
- `npm test -- -t "reset"` lists one passing test per `ResetReason`.
- `npm run verify:fast -- --only release-guard` lists the four new surfaces as checked.

## 2. Full verify (CI, both platforms)

Push the branch and open a draft pull request; CI runs the full gate (one watcher, polling no more
often than every 2 minutes).

Expected:
- `build-android`, `build-ios`: pass (new deps: VisionCamera 5.2.5, vision-camera-worklets 5.2.5,
  react-native-worklets 0.14.0, `@expo/vector-icons`; local module `modules/face-detector`).
- `native-16kb`: pass; the report lists the new worklets libraries as aligned (FR-037, FR-038).
- `golden-android`, `golden-ios`: pass with no reference change (`selectFace` gives the same face on
  every one-face fixture).
- `e2e-android`, `e2e-ios`: `smoke`, `fake-sequence`, `missing-fixture`, `live-age`,
  `live-permission`, `live-controls` pass (SC-010).
- `e2e-android-16kb`: `smoke` and `live-age` pass (SC-008).

## 3. Scenario checklist (what each flow proves)

| Scenario | How | Expected |
|---|---|---|
| US1 live age | `live-age.yaml` step 2 | box and "Apparent age…" within 5 s on CI (SC-001 CI bound) |
| US1 no face clears | `live-age.yaml` step 5 | `no-face` present, box and result gone |
| US1 static result is stable | core test "static input stable" | identical lines after the window fills |
| US1 multi-face | app Jest with a two-face fake detector | one `face-box`, around the larger face |
| US2 explanation, grant | `live-permission.yaml` step 1 | explanation, Continue, then live result |
| US2 denied / blocked | steps 2, 3 | Ask again / Open settings; no lens switch, no Share |
| US2 resume after settings | reducer + app Jest (`app-foreground` with granted) | camera starts, no restart |
| US3 picker | `live-controls.yaml` step 1 | premium double called once, Age still selected |
| US4 switch | `live-controls.yaml` step 2 | lens `back`, result again |
| US4 no camera | `live-permission.yaml` step 4 | "No camera detected", no prompt |
| US5 accessible result | `live-age.yaml` step 3 | label equals drawn text with "Age." prefix |
| US6 rotation | `live-age.yaml` step 4 | box and result visible in landscape and back |
| Offline (SC-009) | `live-offline.yaml` (Android: airplane mode on before the session); app Jest asserts no `fetch`, `XMLHttpRequest`, `WebSocket` or `EventSource` use during a session | results without network |

## 4. Manual checks (recorded in research.md, not blocking CI)

On the reference device (Samsung Galaxy A54) with a development build and the real camera
(research A-17):
1. Point at a face: first result ≤ 1 s (SC-001); diagnostics show ≥ 8 results/s and ≥ 10 box updates/s
   (SC-002).
2. Run for 60 s: preview stays smooth, no visible stall (SC-003).
3. Rotate: box back on the face ≤ 1 s (SC-007).
4. TalkBack on: the result is read with the classifier name; announcements no more than one per 5 s
   (SC-006).
5. Deny, then permanently deny, then grant in system settings and return: live preview within 2 s
   (SC-004).

Record date, build and numbers in research.md "Validation log". Until recorded, these criteria are
reported as not measured.
