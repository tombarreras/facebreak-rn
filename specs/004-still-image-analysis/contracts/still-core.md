# Contract: Still Core (`packages/core/src/still/`, `classifiers/run.ts`)

Pure TypeScript, Jest in Node, exported from `@facebreak/core` (Principle II, FR-019). Types are in
data-model.md; this file fixes signatures and the tests each module needs.

## `still/viewport.ts`

```ts
export const MIN_ZOOM = 0.1, MAX_ZOOM = 10, PINCH_DAMPING = 0.1;
export const FIT_VIEWPORT: Viewport;
export function clampZoom(zoom: number): number;                 // NaN/∞ → 1 (defensive), else [0.1, 10]
export function pinchStep(zoom: number, ratio: number): number;   // clampZoom(zoom × (1 + 0.1 × (ratio − 1)))
export function panBy(vp: Viewport, dx: number, dy: number): Viewport;
export function fitScale(image: Size, view: Size): number;
export function displayedRect(image: Size, view: Size, vp: Viewport): Rect;     // view points
export function relayout(vp: Viewport, image: Size, oldView: Size, newView: Size): Viewport;
export function renderPlan(image: Size, view: Size, vp: Viewport, pixelRatio: number, maxSide?: number): RenderPlan | null;
export function frameBoxToView(box: Rect, plan: Pick<RenderPlan, 'frameWidth' | 'frameHeight'>, view: Size): Rect | null;
```

Tests (table-driven): clamping at both ends and for repeated steps; `pinchStep` equals native's two
branches (`s < 1` and `s ≥ 1`) in float64 within 1e-12; fit for landscape/portrait/square images in
both orientations; `displayedRect` centre moves with pan and not with zoom; `relayout` keeps the
image point under the view centre (US5 AC2); `renderPlan` for fit, zoom 0.1 (grey border on all sides),
zoom 10 (source a small interior rectangle), pan partly and fully off the image (`null` source),
1 × 1 and 64 × 64 images, the 2048 cap, and non-integer pixel ratios; `frameBoxToView` inverse of the
frame scale.

`still/reference-render.ts` (test support): renders a plan from an RGBA image with nearest-neighbour
sampling over `#444444`, used by the module mock and by tests that check "the classified region
equals the visible viewport" (US3 AC3, AC4) at the pixel level.

## `classifiers/run.ts`

```ts
export interface ClassifierRunPorts { classify(model: ModelName, tensor: Uint8Array): Promise<Scores> }
export interface ClassifierRun { readonly scores: ReadonlyMap<ModelName, Scores>; readonly form: GenderForm }
export function runClassifier(frame: Frame, face: Rect, classifier: ClassifierDefinition, ports: ClassifierRunPorts,
  options: { readonly genderedLocale: boolean }): Promise<ClassifierRun>; // rejects on any port failure
```

Moved out of `LivePipeline.classifyFace` with no behaviour change: one tensor from
`cropFace(frame, face, classifier.primaryCropMode)`, every model in order, `keepTopLabels` when
`topLabels` is set, GenderModel2 reused or run once for the form. Existing `pipeline.test.ts` stays
green unchanged; new `run.test.ts` covers the moved branches directly. Pipeline goldens are unaffected
(no preprocessing or postprocessing change, Principle IV).

## `still/classify.ts`

```ts
export interface StillPorts extends ClassifierRunPorts { detectFaces(frame: Frame): Promise<Rect[]> }
export function classifyStill(frame: Frame, classifier: ClassifierDefinition, ports: StillPorts, ctx: {
  readonly messages: Messages; readonly locale: AppLocale; readonly genderedLocale: boolean;
}): Promise<StillOutcome>; // never rejects
```

Steps: detect → `selectFace(faces, w, h)` → `expandedBoundingBox(face, w, h, primaryCropMode)` →
`runClassifier` → fresh `AveragingWindow`, one `merge` per model at t = 0 → `classifier.display` →
`accessibleText = "<classifier name>. <lines joined by '. '>"` (002 FR-030). No face →
`{ type: 'no-face', accessibleText: messages('still.noFace') }`. Any rejection or thrown display
error → `{ type: 'failed' }`.

Tests: one face, two faces (largest wins, 002 rule, FR-013), no face, detector failure, model failure,
display throws, gendered locale, determinism (same inputs twice → deep-equal, FR-011), and parity: for
each pipeline fixture with a recorded reference, a one-frame `LivePipeline` run and `classifyStill`
give the same lines when given the same frame and fake ports.

## `still/state.ts`

```ts
export const INITIAL_STILL_STATE: StillState;
export function stillReducer(state: StillState, event: StillEvent): { state: StillState; effects: StillEffect[] };
export function stillView(state: StillState, messages: Messages): StillView;
export type StillEffect =
  | { type: 'acquire'; token: number; kind: ImageSourceKind }
  | { type: 'prepare'; token: number; uri: string }
  | { type: 'open-image'; image: StillImage }
  | { type: 'close-image'; image: StillImage }
  | { type: 'delete-file'; path: string }
  | { type: 'classify'; request: StillRequest }
  | { type: 'announce'; text: string }
  | { type: 'exit-to-live' };
```

Events and transitions: data-model.md § Still session state. Invariants tested over random event
sequences (seeded generator): `latestSeq` strictly increases; an outcome is applied only for
`latestSeq`; at most one working copy is referenced at a time and every replaced or discarded copy
gets one `delete-file`; `exit-to-live` only when no image is held; a cancelled or failed acquisition
never changes `image`, `viewport` or `outcome` (FR-005); `announce` only for applied outcomes
(FR-026); zoom always within [0.1, 10].

## `still/bottom-bar.ts`

```ts
export function stillBottomBarEntries(cameras: CameraSet | 'unknown', built: ReadonlySet<BuiltFeature>): BottomBarEntry[];
```

Order `live, gallery, take-picture, classifier-picker, share` (FR-008); rules in data-model.md.
`BottomBarEntryId` gains `'live'`; `bottomBarEntries` (live screen) is unchanged.

## `still/working-copy.ts`

```ts
export const STILL_CACHE_DIR = 'still';
export const PICKER_CACHE_DIR = 'ImagePicker';
export function workingCopyName(token: number): string;            // `${token}.jpg`
export function isAppCacheUri(uri: string, cacheRoot: string): boolean;
```

Used by the adapter to decide what it may delete (FR-021: never a file outside the app cache).
