# Contract: test seams, release guard and Maestro flows

## New test-only surface (FR-075, A-25)

`src/testing/fake-review.ts` (marker `FACEBREAK_FAKE_REVIEW`) and
`src/testing/review-test-controls.tsx` (marker `FACEBREAK_REVIEW_TEST_CONTROLS`), with same-export
stubs under `src/testing-stub/` (stub `createFakeReview` returns `null`; controls render nothing).
`scripts/verify/release-guard/surfaces.json` gains:

```json
{ "name": "fake-review", "spec": "007-settings-privacy-licenses", "requirement": "FR-075", "kind": "code",
  "markers": ["FACEBREAK_FAKE_REVIEW", "FACEBREAK_REVIEW_TEST_CONTROLS"],
  "modules": ["fake-review.ts", "review-test-controls.tsx"] }
```

```ts
export interface FakeReview { port: ReviewPort; clock: Clock; requests(): number; advance(ms: number): void; subscribe(l: () => void): () => void }
export function createFakeReview(opts: { firstLaunchAgoMin?: number; appStartAgoMin?: number; baseNow?: () => number }): FakeReview | null;
```

The fake clock is `Date.now() + offset`. With `reviewFirstLaunchAgoMin=N`, the fake seeds
`review.firstLaunchAt = now − N min` in the snapshot before `ReviewTrigger` is created (test builds
only); `reviewAppStartAgoMin=M` starts the session `M` minutes in the past.

## New launch arguments (`src/adapters/launch-args.ts`, ignored by production)

| Argument | Values | Effect |
|---|---|---|
| `review` | `fake` (default in the test variant) / `real` | which `ReviewPort` |
| `reviewFirstLaunchAgoMin` | integer 0–100000 | seeds first launch |
| `reviewAppStartAgoMin` | integer 0–1440 | seeds app start |

Invalid values raise `LaunchArgumentsError` like the others.

## Hidden controls and diagnostics (test builds only)

- `review-requests` (text: count), `review-streak` (text), `test-review-advance-hour` (button, +60
  min), rendered by `review-test-controls.tsx` in the live and still diagnostics strips.
- `test-diagnostics.tsx` gains `overlay-style` (`color=<key> width=<n> text=<key> size=<key>`),
  `detector-mode` (`fast`/`accurate`, the mode of the detector in use), `averaging-window-s` (A-24).

## Maestro flows (`e2e/flows/`, fake camera `age/pipeline-03`, Android and iOS)

| Flow | Story | Steps (abridged) |
|---|---|---|
| `settings-appearance.yaml` | US1 | `settings-button` → defaults visible (AC1) → Box color → Red → Font color → Yellow → Font size → Very Large → Box line width → 10 → back → `overlay-style` = `color=red width=10 text=yellow size=veryLarge` → relaunch (no clearState) → same → relaunch with `locale: es` → Settings shows "Rojo" and the style is unchanged (AC4, A-23) → no consent/usage/ads text (SC-007) |
| `settings-numeric.yaml` | US2 | Box line width → "abc" → `settings-number-error` visible, row still 5 → "12" → OK → back → `width=12`; Analysis time → "2.5" → error → "10" → `averaging-window-s` = 10 |
| `settings-privacy.yaml` | US3 | (Android: airplane mode on, as `live-offline`) Settings → Privacy notice → "never leave your device" and "no advertising, no analytics and no tracking" visible → scroll → `privacy-view-online` visible |
| `settings-detection.yaml` | US4 | Performance mode → Slow and even more accurate → back → `detector-mode` = `accurate` and `live-result` visible |
| `settings-licenses.yaml` | US5 | Open source licenses → "Face id", "inipagistudio", "Crown", "Freepik" visible → scroll to `license-npm:react-native@…` → open → `license-detail-text` contains "MIT License" |
| `settings-about.yaml` | US6 | `settings-premium-status` shows the free text → tap → `premium-status-free` → back → About → `about-version` matches `Version .* \(\d+\)` and both disclaimer lines visible; repeat with `entitlement: premium` to see the premium text (US6 AC1) |
| `settings-review.yaml` | US7 | `reviewFirstLaunchAgoMin: 120`, `reviewAppStartAgoMin: 10` → choose 6 different classifiers → `review-requests` = 1 → Settings → In-App review off → back → advance hour → 6 changes → `review-requests` still 1 |

`still-reclassify.yaml` gains the Settings step deferred by 004 A-16: open Settings from the still
screen, change Performance mode, return, assert the result is redrawn (004 §9).

`tests/repo/e2e-flows.test.ts` learns the new testIDs. The device lanes' flow lists in
`scripts/verify/e2e/maestro-runner.ts` pick the flows up by directory as today.
