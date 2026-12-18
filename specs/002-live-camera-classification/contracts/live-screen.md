# Contract: Live Screen UI, Strings and Accessibility

The launcher screen (`app/index.tsx` → `src/ui/live/LiveScreen.tsx`). The UI is a thin adapter: all
decisions come from `liveScreenReducer`, `LivePipeline` and `AnnouncementGate` in the core
([live-pipeline.md](live-pipeline.md), [../data-model.md](../data-model.md)).

## Layout (portrait and landscape are the same, FR-035, A-4)

```
┌──────────────────────────────────────────┐
│ [premium]                     [settings] │  top bar, inside safe area (hidden until 006 / 007)
│                                          │
│            full-screen preview           │
│          ┌──────────┐                    │
│          │ face box │  (rounded, shadow) │
│          └──────────┘                    │
│ Apparent age: 8 years (5 to 12)          │  result lines, bottom start, stacked upward
├──────────────────────────────────────────┤
│ [Gallery] [Take picture] [Age ▾] [⇄] [Share] │  bottom bar, 60 dp, black (inventory §2)
└──────────────────────────────────────────┘
```

- Start/end, not left/right, for every horizontal position (RTL in 008).
- Bottom bar order is fixed (FR-033); hidden entries collapse (FR-034, A-14). In 002 the bar shows the
  picker and, with two cameras, the lens switch.
- Touch targets ≥ 44×44 dp (FR-031). Icons from `@expo/vector-icons` (MaterialIcons).
- The overlay (`face-box`) and preview are mirrored for the front lens; text is not (FR-008).

## Stable testIDs (FR-032)

Kept from 001: `main-screen` (live screen root), `frame-source-id`, `frame-count` (now in the test-only
diagnostics strip, research A-20), `frame-source-error`.

| testID | Element | Content / notes |
|---|---|---|
| `live-preview` | preview container | camera or fake preview |
| `face-box` | box view | present only when a face is boxed; `collapsable={false}` so it is not flattened |
| `live-result` | result container | text = the drawn lines; `accessibilityLabel` = accessible text |
| `live-result-line-<n>` | each line | n from 0, top to bottom |
| `no-face` | hidden accessible element | present when `noFace`; label "No face detected" |
| `analysis-unavailable` | message | with `analysis-retry` button |
| `camera-unavailable` | message | with `camera-retry` button |
| `permission-explanation` | explanation screen | with `permission-continue` button |
| `permission-denied` | denied message | with `permission-ask-again` button |
| `permission-blocked` | permanently denied message | with `permission-open-settings` button |
| `no-camera` | "No camera detected" message | |
| `bottom-bar` | bottom bar | |
| `bar-gallery`, `bar-take-picture`, `bar-share` | entries | absent until 004/005 |
| `classifier-picker` | picker button | label: "Classifier, <name>" |
| `classifier-option-<id>` | picker list item | `accessibilityState.selected`; locked suffix |
| `switch-lens` | lens switch | absent unless both cameras exist |
| `top-premium`, `top-settings` | top-bar icons | absent until 006/007 |

Test-only diagnostics strip (absent in production): `frame-source-id`, `frame-count`, `active-lens`
(`front` / `back`), `premium-requests` (count of premium entry point calls), `first-result-ms`,
`results-per-second`.

## Strings (English; keys in `packages/core/src/i18n/en.ts`; 008 translates)

Reviewed under "Delegated reviews" in [../research.md](../research.md).

| Key | English |
|---|---|
| `classifier.age` | Age |
| `age.apparent` | Apparent age: |
| `age.years` | years |
| `age.to` | to |
| `live.noFace` | No face detected |
| `permission.explain.title` | Camera access |
| `permission.explain.body` | FaceBreak uses your camera to analyse faces live. The analysis happens on this device: images are never uploaded or stored. |
| `permission.explain.continue` | Continue |
| `permission.denied.body` | Camera access is off, so live analysis can't run. |
| `permission.denied.gallery` | You can still analyse photos from your gallery. |
| `permission.denied.askAgain` | Ask again |
| `permission.blocked.body` | Camera access is off, so live analysis can't run. To turn it on, allow camera access for FaceBreak in Settings. |
| `permission.blocked.openSettings` | Open settings |
| `camera.none` | No camera detected |
| `camera.unavailable` | Camera unavailable |
| `analysis.unavailable` | Analysis unavailable |
| `common.tryAgain` | Try again |
| `picker.label` | Classifier |
| `picker.locked` | locked, premium |
| `lens.switch` | Switch camera |
| `lens.front` | Front camera |
| `lens.back` | Back camera |

`permission.denied.gallery` is appended only when the Gallery entry point is built (A-14).
iOS `NSCameraUsageDescription`: "FaceBreak uses the camera to analyse faces live on this device.
Images never leave your phone."

## Accessibility (FR-030, FR-031, FR-042)

- `live-result`: `accessible`, `accessibilityRole="text"`, label = `accessibleText`
  ("Age. Apparent age: 8 years (5 to 12)").
- `no-face`: an accessible, visually empty element labelled "No face detected" (nothing is drawn,
  FR-025).
- Announcements: when `AnnouncementGate.offerLive` (or, from a timer at `pendingDueAtMs()`, `pendingLive`; research A-38) returns text, call
  `AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true })`. No
  `accessibilityLiveRegion` on the result (avoids double announcements on Android).
- Picker: role `button`, label "Classifier, Age", hint opens the list; list items role `menuitem`
  with `accessibilityState={{ selected }}` and the locked suffix.
- Lens switch: role `button`, label "Switch camera", value "Front camera" / "Back camera".

## Lifecycle (FR-005, FR-036)

| Event | Effect |
|---|---|
| AppState → background, or screen blurred | stop frame source (camera released), pipeline reset on next start |
| AppState → active, or screen focused | re-check permission and cameras, re-read settings; start source if `shouldRunCamera` |
| Rotation | layout only; source keeps running; box re-mapped on layout (SC-007) |
| Lens switch | stop, switch device, start; `reset('lens-switched')` |
