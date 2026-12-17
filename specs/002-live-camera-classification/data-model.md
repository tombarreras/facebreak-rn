# Data Model: Live Camera Classification

All types live in `@facebreak/core` (`packages/core/src/live/` and `packages/core/src/classifiers/`)
unless noted. They are plain data: no React Native, Expo or native types (Principle II). Existing
types from 001/009 are referenced, not redefined: `Frame`, `FrameSource`, `FrameSourceError`
(`frames/`), `Rect`, `expandedBoundingBox`, `cropFace` (`geometry/`), `ModelName`, `CropMode`,
`buildInputTensor` (`models/`), `faceArea` (`golden/census.ts`).

Nothing here is persisted. The lens is not saved (FR-010); the selected classifier's persistence is
003's (FR-033).

---

## Camera state

### PermissionStatus

`'not-asked' | 'granted' | 'denied' | 'permanently-denied'`

Derived from the platform status by `mapPermission(platform, askedThisSession, lastAnswer)`
(research A-6):

| Platform status | Asked this session and refused | → PermissionStatus |
|---|---|---|
| `authorized` | any | `granted` |
| `denied`, `restricted` | any | `permanently-denied` |
| `not-determined` | no | `not-asked` |
| `not-determined` | yes | `denied` |

### CameraSet

`{ front: boolean; back: boolean }`. `external` devices count as `back` (A-15).

### Lens

`'front' | 'back'`.
- `defaultLens(set)`: `front` if present, else `back`, else `null` (FR-007).
- `canSwitchLens(set)`: `front && back` (FR-009).
- Mirrored iff `front` (FR-008).

### LiveScreenState (reducer state)

| Field | Type | Notes |
|---|---|---|
| `permission` | `PermissionStatus` | |
| `cameras` | `CameraSet \| 'unknown'` | `'unknown'` until the adapter reports |
| `lens` | `Lens \| null` | from `defaultLens`; changed only by `switch-lens` |
| `explanationAcknowledged` | `boolean` | set by Continue; session only (A-7) |
| `requesting` | `boolean` | system prompt showing |
| `foreground` | `boolean` | from AppState |
| `focused` | `boolean` | false while another screen covers this one (FR-036) |
| `sourceError` | `FrameSourceError \| null` | camera busy, hardware error, fixture errors |
| `analysisError` | `boolean` | from the pipeline (A-3, A-24) |
| `classifierId` | `string` | current selection; default `'age'` |

**Initial state** (research A-25): `permission: 'not-asked'`, `cameras: 'unknown'`, `lens: null`,
`explanationAcknowledged: false`, `requesting: false`, `foreground: true`, `focused: true`,
`sourceError: null`, `analysisError: false`, `classifierId: DEFAULT_CLASSIFIER_ID`.

**Events**: `cameras-detected`, `permission-checked`, `continue-tapped`, `permission-answered`,
`ask-again-tapped`, `open-settings-tapped`, `app-foreground`, `app-background`, `focus`, `blur`,
`switch-lens`, `source-error`, `analysis-error`, `analysis-recovered`, `retry-tapped`,
`classifier-selected`.

**Derived mode** (`screenMode(state)`), first match wins:

| Mode | Condition | Shows |
|---|---|---|
| `no-camera` | `cameras` has neither front nor back | "No camera detected"; no permission request (FR-011) |
| `checking` | `cameras === 'unknown'` | blank preview area |
| `explain` | `permission === 'not-asked'` and not `requesting` | explanation + Continue (FR-002) |
| `requesting` | `requesting` | explanation stays visible under the system prompt |
| `denied` | `permission === 'denied'` | denied message + Ask again (FR-003) |
| `permanently-denied` | `permission === 'permanently-denied'` | denied message + Open settings (FR-004) |
| `paused` | `!foreground \|\| !focused` | camera released (FR-036) |
| `camera-unavailable` | `sourceError !== null` | "Camera unavailable" + Try again |
| `analysis-unavailable` | `analysisError` | live preview + "Analysis unavailable" + Try again (A-3) |
| `live` | otherwise | preview, overlay, results |

`shouldRunCamera(state)` = mode is `live` or `analysis-unavailable`. Every transition into it from
another mode is a camera (re)start and resets the pipeline (FR-018).

### BottomBarEntry

`{ id: 'gallery' | 'take-picture' | 'classifier-picker' | 'switch-lens' | 'share'; visible: boolean }`,
in FR-033 order. `bottomBarEntries(state, built: ReadonlySet<'gallery' | 'take-picture' | 'share'>)`:

| Entry | Visible when |
|---|---|
| gallery | `built.has('gallery')` (always offered when built: FR-006, FR-011) |
| take-picture | built and mode is `live` or `analysis-unavailable` |
| classifier-picker | always |
| switch-lens | `canSwitchLens` and mode is `live` or `analysis-unavailable` |
| share | built and mode is `live` or `analysis-unavailable` |

Top bar: `premium-status` visible when 006 is built; `settings` visible when 007 is built (FR-033,
FR-034). In 002 the `built` set is empty (research A-14).

---

## Detection and selection

### FaceBox

`Rect` in frame pixel coordinates (from the face-detector module, rounded to integers like
`android.graphics.Rect`).

### selectFace(faces, frameWidth, frameHeight, minFaceRatio = 0) → `Rect | null`

1. Drop faces with `width < minFaceRatio × frameWidth`. The default 0 drops nothing: FR-012 is
   applied by the detector's ML Kit `minFaceSize` 0.1, as native does (A-1).
2. Largest `faceArea` wins (FR-013).
3. Exactly equal area: smallest squared distance from box centre to frame centre.
4. Still equal: first in detector order.

Used by the live pipeline and by 001's golden runner (FR-041).

---

## Classification

### ClassifierDefinition (catalogue entry, contracts/catalogue.md)

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | stable, e.g. `'age'`; what 003 saves |
| `nameKey` | `MessageKey` | localized name, e.g. `classifier.age` |
| `models` | `readonly { model: ModelName; cropMode: CropMode }[]` | Age: `[{ AgeModel5, 'shoulders' }]` |
| `primaryCropMode` | `CropMode` | the box and crop for the overlay (FR-014) |
| `topLabels?` | `number` | labels kept per classification before averaging (Emotions: 2, FR-039) |
| `display` | `(averaged: ReadonlyMap<ModelName, Scores>, messages: Messages) => string[]` | display rule; result lines (averaged scores per model) |

### PickerEntry

`{ id; name: string; locked: boolean; selected: boolean }`. `locked` from `Entitlements.isLocked(id)`;
locked entries show 003's premium marker (FR-028).

### ClassificationSample

`{ timestampMs: number; scores: Readonly<Record<string, number>> }` per model. `timestampMs` is the
source frame's `timestampMs`.

### AveragingWindow

Per model, per label: `{ timestampMs, score }[]`.
- `merge(model, scores, nowMs, windowMs)` → averaged scores for the labels in `scores` only.
  Before adding, drops that label's samples with `timestampMs < nowMs − windowMs`.
  `windowMs = round(analysisTimeS) × 1000` (native).
- `clear()` empties every model and label.
- Invariant (SC-005): after `clear()`, no earlier sample contributes to any result.

### ResetReason

`'classifier-changed' | 'no-face' | 'lens-switched' | 'camera-restarted' | 'analysis-time-changed' |
'retry'` (FR-018). Every reason clears the window, the displayed lines, the throttle timestamp and the
failure tracker.

---

## LivePipeline (contracts/live-pipeline.md)

**Ports**: `detectFaces(frame) → Promise<Rect[]>`, `classify(model, tensor) → Promise<Scores>`.

**Internal state**:

| Field | Notes |
|---|---|
| `busy` | a frame is in progress; new frames are dropped (FR-015) |
| `throttle` | `ScheduleThrottle` (FR-016, research A-40): next due time on a 100 ms schedule with 15 ms tolerance; due at once after reset |
| `lines` | last displayed result lines |
| `window` | `AveragingWindow` |
| `firstFailureAtMs` | start of the current run of failed classifications, or null |
| `hadFace` | a face was seen since the last reset |

**Per-frame outcome** (`process(frame)` resolves to one of):
- `dropped`: busy.
- `no-face`: no face after selection → reset (`no-face`), state has no box, no lines.
- `tracked`: face found, throttled → box updated, lines unchanged.
- `classified`: face found, model ran → box and lines updated.
- `failed`: detection or inference threw → frame dropped; if failures have lasted
  `≥ windowMs` with no success since a face was seen, `analysisError` becomes true (A-3).

### LiveViewState (output, rendered by the UI)

| Field | Type | Notes |
|---|---|---|
| `frameSize` | `{ width; height } \| null` | for coordinate mapping |
| `box` | `Rect \| null` | crop rectangle in frame coordinates; null when no face (FR-025) |
| `lines` | `readonly string[]` | display-rule output; empty when no face |
| `noFace` | `boolean` | true when the last processed frame had no face |
| `accessibleText` | `string` | `"<classifier name>. <lines joined>"` or "No face detected" (FR-030) |
| `analysisError` | `boolean` | |
| `metrics` | `LiveMetrics` | |

### LiveMetrics (in memory only, FR-021)

`firstResultMs` (from first face frame to first lines), `resultsPerSecond`, `boxUpdatesPerSecond`
(rolling 2 s), `droppedFrames`, `processedFrames`.

---

## Overlay geometry

### frameRectToView(rect, frame, view, { fit: 'cover', mirrored }) → `Rect | null`

Scale `s = max(view.w / frame.w, view.h / frame.h)`; offset centres the scaled frame; mirroring maps
`x → view.w − x` (and swaps left/right); the result is clipped to `[0, view.w] × [0, view.h]`, null if
empty. Used for the box (FR-008, FR-022, Edge Cases).

### Result text layout

`resultFontSize(lineCount, availableHeightDp, fontScale)` → `22 × scale` if
`3 × 22 × lineCount < availableHeight`, else `18 × scale` (A-9).

---

## Settings (until 007)

### LiveSettings

| Field | Default | Native key |
|---|---|---|
| `boxColor` | green `#00FF00` | `pref_key_face_box_line_color` |
| `boxWidthPx` | 5 | `pref_key_face_box_line_width` |
| `textColor` | white `#FFFFFF` | `pref_key_classifier_text_color` |
| `fontScale` | 1.0 (Medium) | `pref_key_classifier_text_size` |
| `performanceMode` | `'fast'` | `lpfdpm` |
| `analysisTimeS` | 5 | `pref_key_live_preview_prediction_averaging_seconds` |

`SettingsSource { get(): LiveSettings; subscribe(listener): unsubscribe }`. 002 ships a constant
source. A change of `analysisTimeS` resets the pipeline (`analysis-time-changed`); colour and size
changes apply on return to the screen (Edge Cases).

---

## Announcements

### AnnouncementGate (FR-030, FR-042)

| Field | Notes |
|---|---|
| `lastAnnouncedText` | never re-announce identical text |
| `lastLiveAnnouncementMs` | 5 s limit for live announcements (results and no-face share it) |
| `announcedInitialNoFace` | the first no-face after the preview starts is announced once |
| `pending` | the latest change refused only by the 5 s limit (research A-38) |

`offerLive(text, kind: 'result' | 'no-face', nowMs) → string | null` returns the text to announce or
null. `pendingDueAtMs() → number | null` and `pendingLive(nowMs) → string | null` announce a held-back
change once the limit passes, if it is still current and not the last announced text (A-38).
`offerOneOff(text) → string` (always announces; for 004/006/007 messages). A no-face
announcement is only offered on a face → no-face change, or for the first no-face state after start.
The entertainment line (003) is never part of `text`.
