// The share snapshot and the Share control's state (data-model.md § Share snapshot, § Share
// availability; FR-001 to FR-009; research A-6, A-10, A-11). A snapshot is the frozen displayed
// state, built synchronously in the tap handler: it holds references (the frame, the lines array),
// never copies, and building it never changes live or still state (FR-009).
import type { ClassifierDefinition } from '../classifiers/definition.ts';
import { classifierName } from '../classifiers/definition.ts';
import type { FramingKey } from '../classifiers/framing.ts';
import { framingLines } from '../classifiers/framing.ts';
import type { Frame } from '../frames/frame-source.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import type { Messages } from '../i18n/messages.ts';
import type { Lens } from '../live/lens.ts';
import { isMirrored } from '../live/lens.ts';
import type { Size } from '../live/mapping.ts';
import type { LiveViewState } from '../live/pipeline.ts';
import type { BuiltFeature, LiveScreenMode } from '../live/screen-state.ts';
import type { LiveSettings } from '../live/settings.ts';
import type { StillState, StillView } from '../still/state.ts';
import type { Viewport } from '../still/viewport.ts';

export type ShareDirection = 'ltr' | 'rtl';

export interface ShareTextStyle {
  /** Settings (007); '#00000000' (Transparent) allowed. */
  readonly boxColor: string;
  /** Points (007 FR-010, A-6); the composer multiplies it by the output scale. */
  readonly boxWidthPt: number;
  readonly textColor: string;
  readonly fontScale: number;
}

export interface ShareFraming {
  readonly key: FramingKey;
  readonly text: string;
}

export interface ShareSnapshotBase {
  /** dp: the live preview area or the still image area. */
  readonly viewSize: Size;
  /** Device px per dp at the tap. */
  readonly pixelRatio: number;
  readonly classifierId: string;
  /** Localized display name, never with 003's premium marker. */
  readonly classifierName: string;
  /** Exactly the displayed result lines (≥ 1), by identity. */
  readonly lines: readonly string[];
  /** 003 framingLines, localized, in order. */
  readonly framing: readonly ShareFraming[];
  /** messages('share.header'). */
  readonly headerTemplate: string;
  readonly style: ShareTextStyle;
  readonly direction: ShareDirection;
}

export interface LiveShareSnapshot extends ShareSnapshotBase {
  readonly source: 'live';
  /** The frame the displayed result came from (A-6). */
  readonly frame: Frame;
  /** fpx, in `frame`. */
  readonly box: Rect;
  /** Front lens (002 isMirrored). */
  readonly mirrored: boolean;
}

export interface StillShareSnapshot extends ShareSnapshotBase {
  readonly source: 'still';
  /** 004's working copy. */
  readonly image: { readonly path: string; readonly width: number; readonly height: number };
  /** 004 zoom/pan at the tap. */
  readonly viewport: Viewport;
  /** fpx, in the classified frame. */
  readonly box: Rect;
  /** The classified frame's size. */
  readonly frameSize: Size;
}

export type ShareSnapshot = LiveShareSnapshot | StillShareSnapshot;

export interface ShareControl {
  readonly visible: boolean;
  /** False → accessibilityState.disabled; taps do nothing (FR-003, FR-004). */
  readonly enabled: boolean;
  /** A share is composing or the sheet is open: taps are ignored (FR-021, A-11). */
  readonly busy: boolean;
}

interface ShareContextBase {
  readonly viewSize: Size | null;
  readonly pixelRatio: number;
  readonly classifier: ClassifierDefinition;
  readonly messages: Messages;
  readonly settings: Pick<LiveSettings, 'boxColor' | 'boxWidthPt' | 'textColor' | 'fontScale'>;
  readonly direction: ShareDirection;
}

export interface LiveShareContext extends ShareContextBase {
  readonly lens: Lens | null;
  /** The live screen's mode at the tap: a snapshot exists only in `live` (A-10). */
  readonly mode: LiveScreenMode;
}

export type StillShareContext = ShareContextBase;

/** Live: shown when built and the camera runs; enabled with a displayed box and result (A-10). */
export function liveShareControl(args: {
  readonly built: ReadonlySet<BuiltFeature>;
  readonly mode: LiveScreenMode;
  readonly cameraRunning: boolean;
  readonly view: LiveViewState;
  readonly busy: boolean;
}): ShareControl {
  const { built, mode, cameraRunning, view, busy } = args;
  const visible = built.has('share') && cameraRunning;
  const enabled = visible && mode === 'live' && view.box !== null && view.frame !== null && view.lines.length > 0 && !view.analysisError;
  return { visible, enabled, busy };
}

/** Still: shown when built (never depends on the camera); enabled while a box and result are shown (A-10). */
export function stillShareControl(args: {
  readonly built: ReadonlySet<BuiltFeature>;
  readonly state: StillState;
  readonly view: StillView;
  readonly busy: boolean;
}): ShareControl {
  const { built, state, view, busy } = args;
  const visible = built.has('share');
  const enabled =
    visible && state.phase === 'showing' && state.image !== null && !state.gesture && view.box !== null && view.lines.length > 0 && !view.loading;
  return { visible, enabled, busy };
}

const hasArea = (s: Size | null): s is Size => s !== null && s.width > 0 && s.height > 0 && Number.isFinite(s.width) && Number.isFinite(s.height);

function base(lines: readonly string[], ctx: ShareContextBase, viewSize: Size): ShareSnapshotBase {
  const { classifier, messages, settings } = ctx;
  return {
    viewSize,
    pixelRatio: ctx.pixelRatio,
    classifierId: classifier.id,
    classifierName: classifierName(classifier, messages),
    lines,
    framing: framingLines(classifier.id, lines.length).map((key) => ({ key, text: messages(key) })),
    headerTemplate: messages('share.header'),
    style: { boxColor: settings.boxColor, boxWidthPt: settings.boxWidthPt, textColor: settings.textColor, fontScale: settings.fontScale },
    direction: ctx.direction,
  };
}

/** The live snapshot of the displayed state, or null when Share is disabled (FR-005, FR-006). */
export function liveShareSnapshot(view: LiveViewState, ctx: LiveShareContext): LiveShareSnapshot | null {
  if (ctx.mode !== 'live' || view.box === null || view.frame === null || view.lines.length === 0 || view.analysisError) return null;
  if (!hasArea(ctx.viewSize) || !(ctx.pixelRatio > 0)) return null;
  return { ...base(view.lines, ctx, ctx.viewSize), source: 'live', frame: view.frame, box: view.box, mirrored: isMirrored(ctx.lens) };
}

/** The still snapshot of the displayed state, or null when Share is disabled (FR-005, FR-007). */
export function stillShareSnapshot(state: StillState, view: StillView, ctx: StillShareContext): StillShareSnapshot | null {
  const image = state.image;
  if (state.phase !== 'showing' || image === null || state.gesture || view.box === null || view.lines.length === 0 || view.loading) return null;
  if (!hasArea(ctx.viewSize) || !(ctx.pixelRatio > 0)) return null;
  return {
    ...base(view.lines, ctx, ctx.viewSize),
    source: 'still',
    image: { path: image.path, width: image.width, height: image.height },
    viewport: state.viewport,
    box: view.box.rect,
    frameSize: view.box.frameSize,
  };
}
