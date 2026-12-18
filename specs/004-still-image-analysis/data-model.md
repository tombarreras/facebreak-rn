# Data Model: Still-Image Analysis

All types below live in the pure core (`packages/core/src/still/`, plus the shared
`classifiers/run.ts`) unless marked *adapter*. Plain TypeScript, no React Native or Expo imports
(Principle II). Units: image pixels (`px`), view points (`pt`, React Native layout units), frame
pixels (`fpx`, the classified RGBA frame).

## Constants

| Name | Value | Source |
|---|---|---|
| `MIN_ZOOM` / `MAX_ZOOM` | 0.1 / 10 | FR-015 |
| `PINCH_DAMPING` | 0.1 | FR-015, native `ScaleListener` |
| `STILL_FILL` | `#444444` (RGBA 68, 68, 68, 255) | FR-024 |
| `WORKING_MAX_SIDE` | 4096 px | research §2, A-8 |
| `WORKING_JPEG_QUALITY` | 95 | native `CLASSIFIED_IMAGE_QUALITY` |
| `STILL_FRAME_MAX_SIDE` | 2048 fpx | research §3, A-9 |

## Image source (FR-020)

```ts
type ImageSourceKind = 'library' | 'camera';
interface ImageRequest {
  readonly kind: ImageSourceKind;
  readonly saveToLibrary: false;          // literal type: no code path can ask for a library write (FR-003)
}
type ImageSourceResult =
  | { readonly type: 'image'; readonly uri: string; readonly origin: 'library' | 'camera' | 'fixture' }
  | { readonly type: 'cancel' }
  | { readonly type: 'error'; readonly reason: 'unavailable' | 'permission' | 'failed'; readonly message: string };
interface ImageSource {
  acquire(request: ImageRequest): Promise<ImageSourceResult>; // never rejects
}
```

Script for the test adapter: `parseImageScript("age/pipeline-01,cancel,error")` →
`ImageScriptStep[]` (`{ type: 'fixture', fixtureId } | { type: 'cancel' } | { type: 'error' }`).
`parseImageScript` rejects an empty item with an `ImageScriptError` naming the item position
(contracts/image-source.md); `src/adapters/launch-args.ts` reports it as a `LaunchArgumentsError` naming
the argument (`stillLibrary` or `stillCapture`). An exhausted script
answers `cancel`.

## Still image

```ts
interface StillImage {
  readonly token: number;        // the acquisition it came from
  readonly path: string;         // app-private working copy (Paths.cache/still/<token>.jpg)
  readonly width: number;        // upright, after orientation and downscaling (px)
  readonly height: number;
  readonly origin: 'library' | 'camera' | 'fixture';
}
```

Validation: `width, height ≥ 1`; `max(width, height) ≤ WORKING_MAX_SIDE`.

## Viewport (FR-015)

```ts
interface Viewport {
  readonly zoom: number;  // relative to fit-centred; clamped to [MIN_ZOOM, MAX_ZOOM]
  readonly panX: number;  // pt; offset of the displayed image centre from the view centre; unbounded
  readonly panY: number;
}
const FIT_VIEWPORT: Viewport = { zoom: 1, panX: 0, panY: 0 };
```

Derived geometry (pure functions in `still/viewport.ts`):

| Function | Result |
|---|---|
| `fitScale(image, view)` | `min(view.w / image.w, view.h / image.h)` (pt per px) |
| `displayedRect(image, view, vp)` | centre `(view.w/2 + panX, view.h/2 + panY)`, size `image × fitScale × zoom` (pt) |
| `pinchStep(zoom, s)` | `clamp(zoom × (1 + 0.1 × (s − 1)))`, `s` = ratio since the previous pinch event (A-6) |
| `panBy(vp, dx, dy)` | `{ ...vp, panX: panX + dx, panY: panY + dy }`, no bounds |
| `relayout(vp, image, oldView, newView)` | keeps the image point at the view centre: `pan' = pan × fit'/fit`, zoom unchanged (US5 AC2) |
| `renderPlan(image, view, vp, pixelRatio)` | `RenderPlan` below, or `null` when the view has no area |
| `frameBoxToView(box, plan, view)` | a frame rectangle mapped to view points (frame and view share an aspect ratio) |

```ts
interface RenderPlan {
  readonly frameWidth: number;   // round(view.w × pixelRatio × k), k = min(1, 2048 / max side)
  readonly frameHeight: number;
  /** Integer source rectangle inside the image; null when no image pixel is visible (all grey). */
  readonly source: { left: number; top: number; right: number; bottom: number } | null;
  /** Where `source` lands in the frame (fpx, fractional allowed). */
  readonly dest: { left: number; top: number; right: number; bottom: number } | null;
}
```

Rules: `source` is the intersection of the displayed rectangle (converted to image px) with the image,
snapped outward to whole pixels, and `dest` is that snapped rectangle mapped back to frame pixels, so
drawing `source → dest` over a `#444444` frame equals native's scale-then-draw. A viewport fully off
the image gives `source = dest = null` (an all-grey frame, which yields no face).

## Classification request and result

```ts
interface StillRequest {
  readonly seq: number;              // strictly increasing per session
  readonly imageToken: number;
  readonly viewport: Viewport;
  readonly viewSize: { width: number; height: number };
  readonly classifierId: string;
  readonly settingsKey: string;      // snapshot of the settings that affect the result (performance mode, 007)
  readonly reason: 'loaded' | 'gesture' | 'classifier' | 'settings' | 'resize' | 'retry';
}

type StillOutcome =
  | { readonly type: 'face'; readonly box: Rect; readonly frameSize: Size; readonly lines: readonly string[]; readonly accessibleText: string }
  | { readonly type: 'no-face'; readonly accessibleText: string }   // still.noFace
  | { readonly type: 'failed' };                                     // FR-027
```

`classifyStill(frame, classifier, ports, ctx)` (`still/classify.ts`): `detectFaces` → `selectFace`
(no face → `no-face`) → `expandedBoundingBox(face, primaryCropMode)` → `runClassifier` (shared with
live, `classifiers/run.ts`) → a fresh `AveragingWindow` with one sample → `classifier.display`. Any
rejected port or display exception → `failed`. Deterministic for equal inputs (FR-011).

`runClassifier(frame, face, classifier, ports, { genderedLocale })` →
`{ scores: Map<ModelName, Scores> (after topLabels), form: GenderForm }` or throws. `LivePipeline`
uses it unchanged in behaviour (its tests and the pipeline goldens must stay green).

## Still session state (`still/state.ts`)

```ts
interface StillState {
  readonly phase: 'acquiring' | 'preparing' | 'showing' | 'closed';
  readonly image: StillImage | null;
  readonly viewport: Viewport;
  readonly viewSize: Size | null;
  readonly pixelRatio: number;
  readonly gesture: boolean;                 // a pinch or pan is in progress: box hidden
  readonly classifierId: string;
  readonly settingsKey: string;
  readonly nextToken: number;                // acquisition tokens
  readonly pendingAcquire: { token: number; kind: ImageSourceKind } | null;
  readonly latestSeq: number;                // last issued request
  readonly classifying: boolean;             // latestSeq has no outcome yet
  readonly outcome: StillOutcome | null;     // the latest applied outcome
  readonly openFailed: boolean;              // "couldn't open this image" banner (FR-007)
  readonly permissionOverlay: boolean;       // A-12
  readonly awayRoute: 'settings' | 'premium' | 'share' | null;
}
```

### Events

| Event | Effect on state | Effects emitted |
|---|---|---|
| `acquire-requested {kind}` | `pendingAcquire = {token: nextToken, kind}`, `phase` = `acquiring` if no image | `acquire(token, kind)` |
| `acquire-finished {token, result}` (stale token → ignored, image file deleted) | cancel: `pendingAcquire = null`; image: `phase = preparing` | cancel without image: `exit-to-live`; image: `prepare(token, uri)`; error: as `prepare-failed` |
| `prepared {token, image}` (stale → `delete-file`) | old image replaced, `viewport = FIT`, `outcome = null`, `openFailed = false`, `phase = showing` | `close-image(old)`, `delete-file(old.path)`, `open-image(new)`, `classify(seq+1, 'loaded')` once `viewSize` is known |
| `prepare-failed {token}` | `openFailed = true`, `pendingAcquire = null`; an existing image, viewport and outcome are kept | – (FR-007: the message is shown first) |
| `open-failed-dismissed` | `openFailed = false` | no image: `exit-to-live` (FR-005 rule) |
| `loading-cancelled` | `pendingAcquire = null` (late results become stale) | no image: `exit-to-live` |
| `view-resized {size, pixelRatio}` | `viewport = relayout(...)`, `viewSize = size` | `classify(…, 'resize')` if an image is shown and the size changed |
| `gesture-started` | `gesture = true` | – |
| `gesture-ended {viewport}` | `gesture = false`, `viewport` clamped | `classify(…, 'gesture')` |
| `viewport-set {viewport}` (test presets) | as `gesture-ended` | as `gesture-ended` |
| `classifier-changed {id}` | `classifierId = id` | `classify(…, 'classifier')` if an image is shown |
| `opened {route}` | `awayRoute = route` | – |
| `focus-returned {settingsKey}` | `awayRoute = null`, `settingsKey` | `classify(…, 'settings')` iff `awayRoute = 'settings'` or the key changed (research §9) |
| `classified {seq, outcome}` | applied only if `seq === latestSeq`: `outcome`, `classifying = false` | `announce(text)` for applied outcomes only (FR-026) |
| `retry-tapped` | – | `classify(…, 'retry')` |
| `take-picture-tapped {permission}` | granted → as `acquire-requested camera`; otherwise `permissionOverlay = true` | – |
| `permission-closed` / `permission-granted` | `permissionOverlay = false` | granted: `acquire(camera)` |
| `live-tapped` (also Android back) | reset to initial, `phase = closed` | `close-image`, `delete-file`, `exit-to-live` |

Derived view (`stillView(state)`): `boxVisible = outcome.type === 'face' && !gesture &&
!classifying-after-a-gesture`; result lines are the last applied `face` outcome's lines (kept during a
gesture and while a new request runs, FR-015); `noFace` shows `still.noFace`; `failed` shows
"Analysis unavailable" + retry and no box (FR-027); `loading` when `phase` is `acquiring`/`preparing`
with an image request pending after the picker returned.

### State transitions

```text
          acquire-requested
 (none) ───────────────▶ acquiring ──cancel/error, no image──▶ closed (exit-to-live)
                            │ image
                            ▼
                         preparing ──prepare-failed, no image──▶ message ──OK/back──▶ closed (exit-to-live)
                            │ prepared
                            ▼
   ┌──────────────────▶ showing ◀───── gesture / classifier / resize / settings / retry
   │                        │                (classify; only latest seq applies)
   │  acquire-requested     │ live-tapped
   └────────────────────────┤
                            ▼
                         closed (close-image, delete-file, exit-to-live)
```

From `showing`, a new acquisition that is cancelled or fails keeps the current image, viewport and
outcome (FR-005, FR-007).

## Bottom bar on the still screen (FR-008)

`stillBottomBarEntries(cameras, built)` → entries in order `live`, `gallery`, `take-picture`,
`classifier-picker`, `share`: `live` and `classifier-picker` always visible; `gallery` iff built;
`take-picture` iff built and the device has a camera (FR-004); `share` iff built (005). The
`BottomBarEntryId` union gains `live`. Top-bar entries reuse `topBarEntries(built)`.

## Working copies (FR-022) *(adapter, decisions in the core)*

| When | Deleted |
|---|---|
| a new image is prepared | the previous working copy |
| the picker's cache copy has been prepared (or failed) | that cache copy |
| `live-tapped` | the current working copy |
| cold start, before the first screen | everything in `Paths.cache/still/` and `Paths.cache/ImagePicker/` |
| a stale acquisition result arrives | its file |

## Metrics (test diagnostics only)

`StillMetrics`: `pickConfirmedAt`, `imageShownAt`, `firstResultAt`, `lastGestureEndAt`,
`lastResultAt`, `requests`, `appliedResults`. Counts and timings only, never image data or result text
outside the result element.

## Messages (keys added to `AppMessageKey`)

`still.noFace`, `still.openFailed`, `still.loading`, `still.cancel`, `still.permission.close`,
`common.ok`, `bar.live`, `bar.gallery`, `bar.takePicture`. English values in contracts/still-screen.md; 008
translates them.
