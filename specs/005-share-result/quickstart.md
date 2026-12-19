# Quickstart: Validating Share Result

How to prove 005 works. Details are in [contracts/](contracts/) and [data-model.md](data-model.md);
this guide says what to run and what to expect.

## Prerequisites

- Node 24, `npm ci` (installs the pinned `expo-sharing` 58.0.24; research §1).
- Private fixtures for the face flows: `npm run assets:fetch` (needs `FACEBREAK_ASSETS_TOKEN`; CI
  has it). Without them the synthetic parts of `share-availability` still run and face flows are
  skipped with a reason, as in 001–004.
- The dev machine is Windows: Android and iOS builds, emulators, simulators and device goldens run
  in CI.

## 1. Fast local gate (Windows)

```sh
npm run verify:fast        # typecheck, lint, Jest (core + app + tests), release-guard unit tests
```

Expect green, including:
- `packages/core/src/share/*.test.ts`: snapshot and enabled rules, header for every classifier with
  the italic logo, wrap/shrink, FR-016 in-bounds/no-overlap for every classifier's longest result,
  RTL positions, mirroring, controller transitions (double tap, failures, ≤ 1 file after 10 shares),
  reference comparison thresholds (contracts/share-core.md);
- `packages/core/src/live/pipeline.test.ts` (new `frame` pairing test; existing tests unchanged) and
  `screen-state.test.ts` (`pausedForShare`);
- `src/ui/share/*.test.tsx`, `src/ui/live/*.test.tsx`, `src/ui/still/*.test.tsx`: Share hidden with
  permission denied, disabled with no result, enabled on result, busy ignores taps, banner once per
  failure, no message on cancel, averaging window kept across a share pause;
- `src/adapters/share/*.test.ts`: only `mimeType`/`UTI`/`dialogTitle` passed to `shareAsync`, files
  only under `cache/share`, cold-start sweep includes it;
- `tests/repo/share-privacy.test.ts`, `tests/repo/testing-stubs.test.ts`,
  `tests/repo/e2e-flows.test.ts` (new testIDs).

## 2. Full gate in CI

Push the branch; the `gate` check runs `npm run verify` on both platforms:
- Android and iOS test builds with `modules/share-image` and `expo-sharing`; 16 KB check, release
  guard (recording target absent from production), `permissions` check unchanged;
- device goldens unchanged (no model or preprocessing change) plus the new `golden-share` step;
- Maestro: `share-still`, `share-live`, `share-availability`, `share-failure`, and every 001–004
  flow, on Android and iOS.

First run only: `golden-share` fails with "no reference for <case>". Download the device-lane
artifact, run `npm run golden:record-share -- --from <dir>` for each platform, review the five
images per platform (research § Delegated reviews), commit them, and push again.

Expected: all pass; `share-last-ms` < 3000 in the flow logs.

## 3. Scenario map

| Story / criterion | Where it is proven |
|---|---|
| US1 share a still result (AC1–AC4) | `share-still.yaml`; `still-fit`, `still-zoom-pan` references; composition tests |
| US2 share the live frame I saw (AC1–AC3) | `share-live.yaml` (`share-frame-match`); pipeline pairing test; `live-front-mirrored` reference; session test for the kept window |
| US3 only when there is something to share (AC1–AC3) | `share-availability.yaml`; `liveShareControl`/`stillShareControl` tests |
| US4 failures explained, nothing left (AC1–AC3) | `share-failure.yaml`; controller tests; privacy repo test; `permissions` check |
| SC-001 | CI bound `share-last-ms` < 3000; ≤ 1 s on the reference device (§4) |
| SC-002 | Jest over a sequence whose result changes every frame (100 % paired) + `share-live` |
| SC-003 | `golden-share-android` / `golden-share-ios` |
| SC-004 | controller test (10 shares, mixed outcomes); `share-files` in flows; no library code (privacy test) |
| SC-005 | FR-016 composition tests for every classifier; reference images |
| SC-006 | `share-availability.yaml` (`share-count` stays 0) |

## 4. Manual reference-device check (after merge)

On the Galaxy A54 (Android) and an iPhone: share from live and from a zoomed still into a messaging
app; check the sheet appears within 1 s (SC-001), the received image matches the screen, has the
header, box, result and disclaimer, and carries no location (inspect with any EXIF viewer). Record
results in research.md; "not measured" until then. No cost, no credentials.
