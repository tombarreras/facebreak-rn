# Data Model: Share Result

All types live in the pure core (`packages/core/src/share/`) unless marked *adapter*. Plain
TypeScript, no React Native or Expo imports (Principle II). Units: view points (`dp`, React Native
layout units), output pixels (`opx`, pixels of the shared JPEG), frame pixels (`fpx`).

## Constants

| Name | Value | Source |
|---|---|---|
| `SHARE_JPEG_QUALITY` | 100 | FR-017, native `saveImageToCache` default |
| `SHARE_MAX_SIDE` | 4096 opx | research A-8 |
| `SHARE_CACHE_DIR` | `share` (under `Paths.cache`) | research §8 |
| `SHARE_MIME_TYPE` / `SHARE_UTI` | `image/jpeg` / `public.jpeg` | FR-017, FR-019 |
| `SHARE_LOGO` | `FaceBreak` (never translated) | FR-013 |
| `BAND_COLOR` / `BAND_TEXT_COLOR` | `rgba(0,0,0,0.5)` / `#FFFFFF` | FR-015 |
| `DISCLAIMER_SCALE` | 0.75 of the result size | FR-015 |
| `RESULT_INSET_DP` | 12 | 002 `ResultText` inset |
| `HEADER_X` / `HEADER_PITCH` | 0.5 × size / 1.5 × size | native `drawClassifierAndLogo` |
| `BOX_RADIUS_PX` / box shadow | 10 / (-5, 5) at 60 % black | 002 A-9 (`FaceBoxOverlay`) |
| text shadow | (-2, 2) dp, radius 3 dp, black | 002 A-10 |
| `MIN_FIT_TEXT_PX` | 8 | research A-23 |
| `MEASURE_REFERENCE_PX` | 100 | research §6 |
| `REFERENCE_PIXEL_TOLERANCE` / `REFERENCE_MAX_DIFFERENT` | 24 per channel / 1 % of pixels | spec Verification, research §12 |

## Share snapshot (FR-005 to FR-009)

The frozen displayed state, built synchronously in the tap handler. Immutable; holds references, not
copies.

```ts
type ShareDirection = 'ltr' | 'rtl';

interface ShareTextStyle {
  readonly boxColor: string;        // settings (007); '#00000000' allowed (Transparent)
  readonly boxWidthPx: number;      // device px
  readonly textColor: string;
  readonly fontScale: number;
}

interface ShareSnapshotBase {
  readonly viewSize: Size;          // dp: the live preview area or the still image area
  readonly pixelRatio: number;      // device px per dp at the tap
  readonly classifierId: string;
  readonly classifierName: string;  // localized display name, no premium marker (003 FR-003)
  readonly lines: readonly string[];          // exactly the displayed result lines (≥ 1)
  readonly framing: readonly { key: FramingKey; text: string }[];  // 003 framingLines, localized
  readonly headerTemplate: string;  // messages('share.header')
  readonly style: ShareTextStyle;
  readonly direction: ShareDirection;
}

interface LiveShareSnapshot extends ShareSnapshotBase {
  readonly source: 'live';
  readonly frame: Frame;            // the frame the displayed result came from (A-6)
  readonly box: Rect;               // fpx, in `frame`
  readonly mirrored: boolean;       // front lens (002 isMirrored)
}

interface StillShareSnapshot extends ShareSnapshotBase {
  readonly source: 'still';
  readonly image: { readonly path: string; readonly width: number; readonly height: number }; // 004 working copy
  readonly viewport: Viewport;      // 004 zoom/pan at the tap
  readonly box: Rect;               // fpx, in the classified frame
  readonly frameSize: Size;         // the classified frame's size
}

type ShareSnapshot = LiveShareSnapshot | StillShareSnapshot;
```

Builders (pure):
- `liveShareSnapshot(view: LiveViewState, ctx): LiveShareSnapshot | null` — null unless
  `liveShareControl(...)` is `enabled`.
- `stillShareSnapshot(state: StillState, view: StillView, ctx): StillShareSnapshot | null` — null
  unless `stillShareControl(...)` is `enabled`.

Rules: building a snapshot never mutates live or still state (FR-009); the lines array is the one
displayed (identity, no reformatting).

## Share availability (FR-001 to FR-004; research A-10, A-11)

```ts
interface ShareControl {
  readonly visible: boolean;
  readonly enabled: boolean;   // false → accessibilityState.disabled, taps do nothing
  readonly busy: boolean;      // a share is composing or the sheet is open (taps ignored)
}
```

| Screen | visible | enabled |
|---|---|---|
| Live | `built.has('share')` and the camera runs (002 `bottomBarEntries`, unchanged: hidden when permission is denied or no camera) | mode `live`, `view.box !== null`, `view.lines.length > 0`, `!view.analysisError` |
| Still | `built.has('share')` (004 `stillBottomBarEntries`, unchanged; never depends on camera permission) | `stillView.box !== null`, `lines.length > 0`, `!loading`, phase `showing` |

`busy` comes from the share controller (below).

## Share composition (FR-010 to FR-018)

```ts
interface ShareComposition {
  readonly width: number;                 // opx
  readonly height: number;
  readonly background: string;            // '#444444' (still fill; also under a live photo)
  readonly photo: PhotoLayer;
  readonly box: BoxLayer | null;
  readonly bands: readonly BandLayer[];   // header band, disclaimer band
  readonly texts: readonly TextRun[];     // in draw order: result lines, header runs, disclaimer runs
  readonly quality: 100;
}

type PhotoLayer =
  | { readonly kind: 'frame'; readonly width: number; readonly height: number;  // fpx (bytes passed separately)
      readonly dest: RectF; readonly mirrored: boolean }                      // cover fit, may exceed output
  | { readonly kind: 'working-copy'; readonly path: string;
      readonly source: PlanRect | null; readonly dest: PlanRect | null };      // 004 renderPlan at SHARE_MAX_SIDE

interface BoxLayer {
  readonly rect: RectF;                   // opx
  readonly radius: number;
  readonly color: string;
  readonly strokeWidth: number;
  readonly shadow: { readonly dx: number; readonly dy: number; readonly color: string };
}

interface BandLayer { readonly rect: RectF; readonly color: string }

interface TextRun {
  readonly role: 'result' | 'header' | 'logo' | 'disclaimer';
  readonly text: string;
  readonly x: number;                     // opx: start edge for 'left', end edge for 'right'
  readonly baseline: number;              // opx
  readonly size: number;                  // opx
  readonly color: string;
  readonly weight: 'regular' | 'semibold';
  readonly italic: boolean;               // true only for role 'logo'
  readonly align: 'left' | 'right';
  readonly shadow: { readonly dx: number; readonly dy: number; readonly radius: number; readonly color: string } | null;
}
```

Derivation: `composeShare(snapshot, metrics: TextMetrics): ShareComposition`, rules in research §7.
`textToMeasure(snapshot): MeasureRequest` lists what `metrics` must contain.

```ts
interface MeasureRequest { readonly items: readonly { text: string; weight: 'regular' | 'semibold'; italic: boolean }[] }
interface TextMetrics { width(text: string, weight: 'regular' | 'semibold', italic: boolean, sizePx: number): number }
// built from the measured widths at MEASURE_REFERENCE_PX by textMetricsFrom(request, widths)
```

Invariants (Jest, FR-016):
- every text run's measured box and every band lies inside `[0, width] × [0, height]`;
- the header band, the result block and the disclaimer band do not intersect;
- exactly one run has `italic: true`, its text is `FaceBreak`, and it is on the last header line;
- the header text with the logo equals the template with `{classifier}` and `{logo}` replaced;
- the result runs' texts, joined per original line, equal `snapshot.lines`;
- one disclaimer line group per framing key, in order;
- no text run is mirrored, whatever `mirrored` is (FR-008);
- output size = `round(viewSize × pixelRatio)` unless capped (A-8), then scaled uniformly to ≤ 4096.

## Share controller (FR-021 to FR-026, FR-029; research §9)

```ts
type SharePhase = 'idle' | 'composing' | 'sheet';
type ShareOutcome = 'completed' | 'cancelled' | 'failed';

interface ShareState {
  readonly phase: SharePhase;
  readonly token: number;             // increments per accepted tap
  readonly currentFile: string | null;
  readonly lastOutcome: ShareOutcome | null;
  readonly failedNotice: number;      // increments on each failure (the banner key)
}

type ShareEvent =
  | { type: 'tapped'; snapshot: ShareSnapshot | null }
  | { type: 'composed'; token: number; fileUri: string }
  | { type: 'compose-failed'; token: number }
  | { type: 'handed-off'; token: number; outcome: 'completed' | 'cancelled' }
  | { type: 'hand-off-failed'; token: number };

type ShareEffect =
  | { type: 'interaction' }                                   // review streak reset (FR-029)
  | { type: 'clear-files' }                                   // delete every file in cache/share (FR-026)
  | { type: 'compose'; token: number; snapshot: ShareSnapshot }
  | { type: 'hand-off'; token: number; fileUri: string }
  | { type: 'delete-file'; fileUri: string }
  | { type: 'show-failed' };                                  // once per failure (FR-023)
```

Transitions:

| From | Event | To | Effects |
|---|---|---|---|
| idle | `tapped` with snapshot | composing (token+1) | `interaction`, `clear-files`, `compose` |
| idle | `tapped` with null (disabled) | idle | none (a disabled control does nothing; FR-003) |
| composing / sheet | `tapped` | unchanged | none (FR-021) |
| composing | `composed` (current token) | sheet | `hand-off` |
| composing | `compose-failed` | idle, outcome failed | `delete-file` (the planned path), `show-failed` |
| sheet | `handed-off` | idle, outcome completed/cancelled | none (file kept, FR-026) |
| sheet | `hand-off-failed` | idle, outcome failed | `delete-file`, `show-failed` |
| any | event with a stale token | unchanged | none |

Invariants: at most one file in `cache/share` after any sequence (`clear-files` precedes every
compose; failures delete theirs); `show-failed` at most once per accepted tap; `interaction` exactly
once per accepted tap whatever the outcome.

## Live screen additions (FR-006, FR-009; research A-6, A-13)

- `LiveViewState.frame: Frame | null` — the frame `box`/`lines` came from; null exactly when `box`
  and `frameSize` are null. Set in `LivePipeline.compose`, no behaviour change otherwise.
- `LiveScreenState.sharing: boolean` and `pausedForShare: boolean`; events `share-started`,
  `share-ended`. `app-background` while `sharing` sets `pausedForShare`; the session's camera
  restart skips `pipeline.reset('camera-restarted')` when `pausedForShare`, then clears it.
  `resumeKeepsWindow(state)` is the pure predicate the hook uses.

## Interaction sink (FR-029; research A-17)

```ts
interface InteractionSink { nonClassifierInteraction(): void }
```

Part of `AppServices`; no-op until 007 connects the review streak.

## Files (FR-025, FR-026)

| File | Written by | Deleted by |
|---|---|---|
| `cache/share/<token>.jpg` | `modules/share-image` (via `.part` + rename) | the next share's `clear-files`; a failure's `delete-file`; the cold-start sweep |
| `cache/share/<token>.jpg.part` | native, during encode | native on failure; `clear-files`; cold-start sweep |

`shareFileName(token)`, `isShareCacheUri(uri, cacheRoot)` (refuses anything outside `cache/share`).

## Reference cases (spec Verification; research §12)

```ts
interface ShareReferenceCase {
  readonly id: 'still-fit' | 'still-zoom-pan' | 'live-front-mirrored' | 'long-result' | 'ancestry' | 'rtl';
  readonly photo: { readonly fixtureId: string };   // synthetic fixture
  readonly snapshot: Omit<ShareSnapshot, 'frame' | 'image'>;  // filled with the decoded fixture on device
}
```

`compareReference(actual: RgbaImage, expected: RgbaImage): { pass: boolean; differentRatio: number; reason?: string }`
— fails on different dimensions or more than 1 % of pixels with any channel difference > 24.
