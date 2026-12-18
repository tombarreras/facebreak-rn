# Quickstart: Validating Still-Image Analysis

How to prove 004 works. Details of each step are in [contracts/](contracts/) and
[data-model.md](data-model.md); this guide only says what to run and what to expect.

## Prerequisites

- Node 24, `npm ci` (installs the pinned `expo-image-picker`, `react-native-gesture-handler`,
  `react-native-reanimated`; research §1, §5).
- Private fixtures for the face flows and `still/50mp`: `npm run assets:fetch` (needs
  `FACEBREAK_ASSETS_TOKEN`; CI has it). Without them, synthetic still fixtures still run and face
  flows are skipped with a reason.
- `npm run fixtures:map` (also run by `prepare` and the verify harness) maps the synthetic stills.
- The dev machine is Windows: Android and iOS builds, emulators and simulators run in CI.

## 1. Fast local gate (Windows)

```sh
npm run verify:fast        # typecheck, lint, Jest (core + app + tests), release-guard unit tests
```

Expect green, including:
- `packages/core/src/still/*.test.ts`: viewport maths, render plans, reducer invariants, `classifyStill`,
  bottom bar, working-copy rules (contracts/still-core.md);
- `packages/core/src/classifiers/run.test.ts` and the unchanged `live/pipeline.test.ts` (shared run);
- `src/ui/still/*.test.tsx`: screen states, effects, stale results ignored, announcements once, cold-start
  sweep, Settings return re-classifies and Premium return does not;
- `src/app-config.test.ts`: picker plugin options, blocked permissions, no photo-library usage strings;
- `tests/repo/still-privacy.test.ts`, `tests/repo/e2e-flows.test.ts` (new testIDs, computed lines),
  `tests/golden/still-orientation.test.ts` (SC-005, host side).

## 2. Full gate in CI

Push the branch; the `gate` check runs `npm run verify` on both platforms:
- Android and iOS test builds (with the new native module and libraries), the 16 KB check, the new
  `permissions` check (SC-006), the release guard (both new markers absent from production);
- device goldens unchanged (no model or preprocessing change), plus the still-orientation device step;
- Maestro: `still-gallery`, `still-capture`, `still-zoom`, `still-reclassify`, `still-survival`,
  `still-large`, and every 001–003 flow, on Android and iOS (SC-007).

Expected: all pass; `still-first-result-ms` < 5000 and `still-last-result-ms` < 3000 in the flow logs.

## 3. Scenario map

| Story / criterion | Where it is proven |
|---|---|
| US1 classify a picked photo (AC1–AC8) | `still-gallery.yaml`; reducer tests for AC3–AC5 |
| US2 take a photo, nothing saved (AC1–AC5) | `still-capture.yaml`; `permissions` check; privacy repo test |
| US3 zoom/pan re-classify (AC1–AC6) | `still-zoom.yaml`; viewport and plan tests (pixel-level grey fill) |
| US4 classifier change / Settings return | `still-reclassify.yaml`; app test for Settings return (A-16) |
| US5 survive leaving and returning | `still-survival.yaml`; reducer tests |
| SC-001, SC-002 | CI bounds in flows; reference device per research §13 |
| SC-003, SC-004 (20 loads), reference figures | manual reference-device run (research §13, A-22) — "not measured" until recorded |
| SC-005 | `still-orientation` Jest + device step |
| SC-006 | `permissions` check, `saveToLibrary: false` unit assertions, privacy repo test (`still-library-writes` = 0 is supporting only, research A-42) |
| SC-007 | the six still flows green on both platforms |
| SC-008 | `classifyStill` determinism test; `still-zoom` preset tapped twice gives the same text |

## 4. Manual reference-device check (after merge)

On the Samsung Galaxy A54 with a release-like test build:
1. Pick a 12 MP and a 50 MP photo; read `still-first-result-ms` (≤ 2000 / ≤ 3000) and image-shown time.
2. Pinch and drag for 5 s on the 50 MP photo with `adb shell dumpsys gfxinfo <pkg> framestats`
   running; average ≥ 55 fps.
3. `dumpsys meminfo <pkg>` before, then 20 × 50 MP loads, then Live; within 10 % of baseline.
4. Take Picture with the real camera; confirm the photo is not in Google Photos / Files.
Record the figures in research.md's validation log. Repeat on an iPhone when one is available.
