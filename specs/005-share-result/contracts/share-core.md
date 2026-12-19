# Contract: Share Core (`packages/core/src/share/`)

Pure TypeScript, exported from `@facebreak/core`. Types are in [data-model.md](../data-model.md).
Every module has a `*.test.ts` next to it (Principle II); `core-boundary` enforces no RN/Expo
imports.

## Modules

| Module | Exports | Tested for |
|---|---|---|
| `snapshot.ts` | `ShareSnapshot`, `liveShareSnapshot`, `stillShareSnapshot`, `liveShareControl`, `stillShareControl` | enabled/disabled rule per screen (FR-003, A-10); snapshot holds the displayed frame, box, lines, classifier name without premium marker, settings, direction; building never mutates inputs (FR-009) |
| `header.ts` | `headerText(template, classifierName)`, `headerWords(...)` | `{classifier}`/`{logo}` substitution for every catalogue classifier; logo never translated; premium marker dropped |
| `text-layout.ts` | `textToMeasure`, `textMetricsFrom`, `wrapWords`, `fitDisclaimer` | greedy wrap, continuation indent, over-long word break by characters, shrink-to-min then wrap, 2 % margin |
| `compose.ts` | `composeShare(snapshot, metrics)`, `shareOutputSize`, `photoLayer`, `boxLayer` | research §7 rules; FR-016 invariants for every classifier's longest result (from 003's display goldens) on 320x320 dp @1x, 360x640 @3x, landscape 640x360 @2x; RTL positions; mirroring of photo and box only; cap at 4096 |
| `controller.ts` | `INITIAL_SHARE_STATE`, `shareReducer` | transitions table; double tap; stale tokens; at most one file after 10 mixed shares (SC-004, with a fake file set); `show-failed` once; `interaction` once per accepted tap |
| `files.ts` | `SHARE_CACHE_DIR`, `shareFileName`, `isShareCacheUri` | names; refuses URIs outside `cache/share` |
| `reference.ts` | `SHARE_REFERENCE_CASES`, `compareReference` | dimensions mismatch fails; 1 % / 24 thresholds at the boundary |
| `index.ts` | re-exports | — |

## Key signatures

```ts
export function liveShareControl(args: {
  built: ReadonlySet<BuiltFeature>; mode: LiveScreenMode; cameraRunning: boolean;
  view: LiveViewState; busy: boolean;
}): ShareControl;

export function stillShareControl(args: {
  built: ReadonlySet<BuiltFeature>; state: StillState; view: StillView; busy: boolean;
}): ShareControl;

export function liveShareSnapshot(view: LiveViewState, ctx: LiveShareContext): LiveShareSnapshot | null;
export function stillShareSnapshot(state: StillState, view: StillView, ctx: StillShareContext): StillShareSnapshot | null;

interface ShareContextBase {
  readonly viewSize: Size; readonly pixelRatio: number;
  readonly classifier: ClassifierDefinition; readonly messages: Messages;
  readonly settings: LiveSettings; readonly direction: ShareDirection;
}
interface LiveShareContext extends ShareContextBase { readonly lens: Lens | null }
type StillShareContext = ShareContextBase;

export function textToMeasure(snapshot: ShareSnapshot): MeasureRequest;
export function textMetricsFrom(request: MeasureRequest, widthsAtReference: readonly number[]): TextMetrics;
export function composeShare(snapshot: ShareSnapshot, metrics: TextMetrics): ShareComposition;

export function shareReducer(state: ShareState, event: ShareEvent): { state: ShareState; effects: ShareEffect[] };
```

`composeShare` throws `ShareLayoutError` only for invalid input (zero-sized view, empty lines, NaN);
the adapter maps any throw to `compose-failed`.

## Changes to existing core modules (no behaviour change unless stated)

| Module | Change |
|---|---|
| `live/pipeline.ts` | `LiveViewState.frame` (research A-6); existing tests unchanged, one new test that `frame` is the frame of the published box |
| `live/screen-state.ts` | `sharing`, `pausedForShare`, `share-started` / `share-ended`, `resumeKeepsWindow` (A-13) |
| `still/viewport.ts` | none: `renderPlan(..., maxSide)` already takes the cap; share passes `SHARE_MAX_SIDE` |
| `i18n/messages.ts`, `en.ts` | keys `bar.share`, `share.header`, `share.chooserTitle`, `share.failed` (contracts/share-ui.md § Strings) |
| `index.ts` | `export * from './share/index.ts'` |
