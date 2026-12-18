# Contract: Live Pipeline (core)

Module: `packages/core/src/live/`, exported from `@facebreak/core`. Platform-free (Principle II):
no React Native, Expo or native imports; runs under Jest in Node. Entities are defined in
[../data-model.md](../data-model.md).

## Public API

```ts
export interface LivePipelinePorts {
  /** Every face in the frame, frame pixel coordinates, detector order. May reject. */
  detectFaces(frame: Frame): Promise<Rect[]>;
  /** Scores per label (0..1), model label order. May reject. */
  classify(model: ModelName, tensor: Uint8Array): Promise<Readonly<Record<string, number>>>;
}

export interface LivePipelineOptions {
  readonly classifier: ClassifierDefinition;
  readonly settings: LiveSettings;          // analysisTimeS is used here
  readonly messages: Messages;              // localized fragments for the display rule
  readonly throttleMs?: number;             // default 100 (FR-016)
  readonly minFaceRatio?: number;           // default 0.1 (FR-012)
}

export type FrameOutcome = 'dropped' | 'no-face' | 'tracked' | 'classified' | 'failed';

export class LivePipeline {
  constructor(ports: LivePipelinePorts, options: LivePipelineOptions);
  /** Never rejects. Resolves after the frame is fully handled (or immediately when dropped). */
  process(frame: Frame): Promise<FrameOutcome>;
  reset(reason: ResetReason): void;
  setClassifier(classifier: ClassifierDefinition): void;   // = reset('classifier-changed') when it differs
  setSettings(settings: LiveSettings): void;                // reset('analysis-time-changed') when analysisTimeS differs
  readonly state: LiveViewState;
  subscribe(listener: (state: LiveViewState) => void): () => void;
}

export function selectFace(faces: readonly Rect[], frameWidth: number, frameHeight: number, minFaceRatio?: number): Rect | null;
export class AveragingWindow { merge(model: string, scores: Readonly<Record<string, number>>, nowMs: number, windowMs: number): Record<string, number>; clear(): void; }
export function ageLines(averaged: Readonly<Record<string, number>>, labels: readonly string[], messages: Messages): string[];
export class AnnouncementGate { offerLive(text: string, kind: 'result' | 'no-face', nowMs: number): string | null; pendingDueAtMs(): number | null; pendingLive(nowMs: number): string | null; offerOneOff(text: string): string; startSession(): void; }
export function frameRectToView(rect: Rect, frame: Size, view: Size, options: { fit: 'cover'; mirrored: boolean }): Rect | null;
export function resultFontSize(lineCount: number, availableHeight: number, fontScale: number): number;
```

## Behaviour per frame

`process(frame)`:
Two stages (FR-015 as amended 2026-12-17, research A-49): **detection** (steps 1 to 4) holds at most
one frame and **classification** (step 5) at most one face. Detection of the next frame runs while
the current face is classified; nothing is queued.

1. If detection is busy → `'dropped'` (FR-015). Otherwise mark detection busy until step 4 ends.
2. `faces = await detectFaces(frame)`; on rejection → failure handling, `'failed'`.
3. `face = selectFace(faces, frame.width, frame.height)`. If null → `reset('no-face')`, publish state
   with `box: null, lines: [], noFace: true` → `'no-face'`.
4. `crop = expandedBoundingBox(face, frame.width, frame.height, classifier.primaryCropMode)`; publish
   `box = crop` (box and crop are the same rectangle, FR-014).
5. If the classification throttle is not due at `frame.timestampMs` → `'tracked'` (lines unchanged,
   FR-016). If classification is busy with an earlier frame, this frame and face replace the held one
   (one slot, A-52) → `'tracked'`. Otherwise mark classification busy until this step ends; after this
   frame's classification, the held face (if still due and from the same reset generation) is
   classified next, and so on; `reset` discards it. The throttle is a 100 ms schedule with a 40 ms
   tolerance (`ScheduleThrottle`, `throttleToleranceMs`, research A-40, A-51): due at once after a reset, then from
   `max(due + throttleMs, t + throttleMs - tolerance)` after a classification at `t`.
   Else, for each of the classifier's models: `tensor = buildInputTensor(cropFace(frame, face, cropMode))`,
   `scores = await classify(model, tensor)`; keep the top `topLabels` labels if set (FR-039);
   `averaged = window.merge(model, scores, frame.timestampMs, round(analysisTimeS) * 1000)`.
   `lines = classifier.display(averaged, messages)`; the throttle records `frame.timestampMs`;
   clear failure tracking; record the first-result latency as clock time (`now()`) minus the first face
   frame's timestamp (T104); publish → `'classified'`.

Failure handling: the frame is dropped, the last lines stay. If `firstFailureAtMs` is null it is set to
the frame timestamp. When a face has been seen since the last reset and
`frame.timestampMs − firstFailureAtMs ≥ windowMs` with no success in between, `analysisError` becomes
true. The next success sets it false (A-3). Failures never throw out of `process`.

Every published state has `accessibleText` computed (FR-030):
- lines non-empty → `"<classifier name>. " + lines.join(". ")`;
- `noFace` → the localized "No face detected";
- otherwise (face found, no result yet) → `""`.

## Age display rule (FR-019, A-8)

Input: averaged scores for all 101 labels. Sort descending by score (stable; ties keep label order).
- `likely` = first label's age (`"Infant"` → 0).
- Walk the sorted list accumulating `Math.fround` scores; track min and max age; stop after the
  label at which the total becomes `> 0.33`.
- `min === max` → `"<apparent_age> <likely>"`; else
  `"<apparent_age> <likely> <years> (<min> <to> <max>)"`.
  English: `Apparent age: 8 years (5 to 12)`, `Apparent age: 8`.

003 owns the definitive rule and its golden tests and supersedes this one if they differ.

## Invariants tested in Jest

- No sample before any `reset(reason)` affects a later result, for every `ResetReason` (SC-005).
- A static input sequence gives an identical `lines` value once the window is full (US1 AC5).
- At most one `classify` call per 100 ms of frame time; box updates on every non-dropped face frame.
- Concurrent `process` calls while a frame is in detection: only that one runs; the others resolve
  `'dropped'` without calling ports. A frame detected while classification is busy resolves `'tracked'`.
- Emotions-style `topLabels: 2` returns only the current top two labels, each averaged over the
  samples where it appeared (FR-039).
- `selectFace` tie-breaks, width filter, empty input.
- `AnnouncementGate`: 5 s limit, no repeats, first no-face once, face→no-face only, one-off exempt.
- `frameRectToView`: cover fit for wider and taller views, mirroring, clipping.
