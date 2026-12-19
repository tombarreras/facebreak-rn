// The still session (data-model.md § Still session state; contracts/still-core.md § still/state.ts;
// research §6, §9). A pure reducer: every decision about when to acquire, prepare, classify, delete,
// announce and leave lives here; the screen's hook only runs the effects and feeds results back as
// events carrying their token or sequence number, so stale results are dropped here (FR-017).
import { DEFAULT_CLASSIFIER_ID } from '../classifiers/definition.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import type { Messages } from '../i18n/messages.ts';
import type { Size } from '../live/mapping.ts';
import type { PermissionStatus } from '../live/permission.ts';
import type { StillOutcome } from './classify.ts';
import type { ImageOrigin, ImageSourceKind, ImageSourceResult } from './image-source.ts';
import type { Viewport } from './viewport.ts';
import { clampZoom, FIT_VIEWPORT, relayout } from './viewport.ts';

export interface StillImage {
  /** The acquisition it came from. */
  readonly token: number;
  /** App-private working copy (Paths.cache/still/<token>.jpg). */
  readonly path: string;
  /** Upright, after orientation and downscaling (px). */
  readonly width: number;
  readonly height: number;
  readonly origin: ImageOrigin;
}

export type StillRequestReason = 'loaded' | 'gesture' | 'classifier' | 'settings' | 'resize' | 'retry';

export interface StillRequest {
  /** Strictly increasing per process. */
  readonly seq: number;
  readonly imageToken: number;
  readonly image: StillImage;
  readonly viewport: Viewport;
  readonly viewSize: Size;
  readonly pixelRatio: number;
  readonly classifierId: string;
  /** Snapshot of the settings that affect the result (performance mode, 007). */
  readonly settingsKey: string;
  readonly reason: StillRequestReason;
}

export type AwayRoute = 'settings' | 'premium' | 'share';

export interface PendingAcquire {
  readonly token: number;
  readonly kind: ImageSourceKind;
  /** `picking`: the system UI is open; `preparing`: it returned an image being decoded. */
  readonly stage: 'picking' | 'preparing';
}

export interface StillState {
  readonly phase: 'acquiring' | 'preparing' | 'showing' | 'closed';
  readonly image: StillImage | null;
  readonly viewport: Viewport;
  readonly viewSize: Size | null;
  readonly pixelRatio: number;
  /** A pinch or pan is in progress: the box is hidden (FR-015). */
  readonly gesture: boolean;
  /**
   * The shown box belongs to an earlier viewport, view size or image (a gesture, preset, resize or
   * new image is waiting for its result): hidden until the new result is applied (FR-015).
   */
  readonly boxStale: boolean;
  readonly classifierId: string;
  readonly settingsKey: string;
  readonly nextToken: number;
  readonly pendingAcquire: PendingAcquire | null;
  /** The last issued request; never decreases, not even across a reset. */
  readonly latestSeq: number;
  /** latestSeq has no outcome yet. */
  readonly classifying: boolean;
  /** The latest applied outcome. */
  readonly outcome: StillOutcome | null;
  /** "Couldn't open this image" (FR-007). */
  readonly openFailed: boolean;
  /** 002's permission screens over the image (A-12). */
  readonly permissionOverlay: boolean;
  readonly awayRoute: AwayRoute | null;
}

export const INITIAL_STILL_STATE: StillState = {
  phase: 'closed',
  image: null,
  viewport: FIT_VIEWPORT,
  viewSize: null,
  pixelRatio: 1,
  gesture: false,
  boxStale: false,
  classifierId: DEFAULT_CLASSIFIER_ID,
  settingsKey: '',
  nextToken: 1,
  pendingAcquire: null,
  latestSeq: 0,
  classifying: false,
  outcome: null,
  openFailed: false,
  permissionOverlay: false,
  awayRoute: null,
};

export type StillEvent =
  | { readonly type: 'acquire-requested'; readonly kind: ImageSourceKind }
  | { readonly type: 'acquire-finished'; readonly token: number; readonly result: ImageSourceResult }
  | { readonly type: 'prepared'; readonly token: number; readonly image: StillImage }
  | { readonly type: 'prepare-failed'; readonly token: number }
  | { readonly type: 'open-failed-dismissed' }
  | { readonly type: 'loading-cancelled' }
  | { readonly type: 'view-resized'; readonly size: Size; readonly pixelRatio: number }
  | { readonly type: 'gesture-started' }
  | { readonly type: 'gesture-ended'; readonly viewport: Viewport }
  | { readonly type: 'viewport-set'; readonly viewport: Viewport }
  | { readonly type: 'classifier-changed'; readonly classifierId: string }
  | { readonly type: 'opened'; readonly route: AwayRoute }
  | { readonly type: 'focus-returned'; readonly settingsKey: string }
  | { readonly type: 'classified'; readonly seq: number; readonly outcome: StillOutcome; readonly announcement: string }
  | { readonly type: 'retry-tapped' }
  | { readonly type: 'take-picture-tapped'; readonly permission: PermissionStatus }
  | { readonly type: 'permission-closed' }
  | { readonly type: 'permission-granted' }
  | { readonly type: 'live-tapped' };

export type StillEffect =
  | { readonly type: 'acquire'; readonly token: number; readonly kind: ImageSourceKind }
  | { readonly type: 'prepare'; readonly token: number; readonly uri: string }
  | { readonly type: 'open-image'; readonly image: StillImage }
  | { readonly type: 'close-image'; readonly image: StillImage }
  | { readonly type: 'delete-file'; readonly path: string }
  | { readonly type: 'classify'; readonly request: StillRequest }
  | { readonly type: 'announce'; readonly text: string }
  | { readonly type: 'exit-to-live' };

export interface StillTransition {
  readonly state: StillState;
  readonly effects: StillEffect[];
}

/** The text announced for an applied outcome (FR-026, A-19). */
export function stillAnnouncement(outcome: StillOutcome, messages: Messages): string {
  return outcome.type === 'failed' ? messages('analysis.unavailable') : outcome.accessibleText;
}

const none = (state: StillState): StillTransition => ({ state, effects: [] });

/** A new classification of the current viewport, if an image is shown and laid out. */
function classify(state: StillState, reason: StillRequestReason): StillTransition {
  if (state.image === null || state.viewSize === null || state.phase === 'closed') return none(state);
  const seq = state.latestSeq + 1;
  const request: StillRequest = {
    seq,
    imageToken: state.image.token,
    image: state.image,
    viewport: state.viewport,
    viewSize: state.viewSize,
    pixelRatio: state.pixelRatio,
    classifierId: state.classifierId,
    settingsKey: state.settingsKey,
    reason,
  };
  return { state: { ...state, latestSeq: seq, classifying: true }, effects: [{ type: 'classify', request }] };
}

function acquire(state: StillState, kind: ImageSourceKind): StillTransition {
  const token = state.nextToken;
  return {
    state: {
      ...state,
      nextToken: token + 1,
      pendingAcquire: { token, kind, stage: 'picking' },
      phase: state.image === null ? 'acquiring' : state.phase,
      permissionOverlay: false,
    },
    effects: [{ type: 'acquire', token, kind }],
  };
}

/** Back to the initial state; tokens and sequence numbers keep counting so late results stay stale. */
function closed(state: StillState): StillState {
  return {
    ...INITIAL_STILL_STATE,
    nextToken: state.nextToken,
    latestSeq: state.latestSeq,
    classifierId: state.classifierId,
    settingsKey: state.settingsKey,
    viewSize: state.viewSize,
    pixelRatio: state.pixelRatio,
  };
}

/** With no image held, the still screen has nothing to show: back to live (FR-005). */
function leaveIfEmpty(state: StillState): StillTransition {
  if (state.image !== null) return none(state);
  return { state: closed(state), effects: [{ type: 'exit-to-live' }] };
}

/** FR-007: the message is shown first; an existing image, viewport and outcome are kept. */
function openFailed(state: StillState): StillState {
  return { ...state, openFailed: true, pendingAcquire: null, phase: state.image === null ? 'preparing' : 'showing' };
}

function setViewport(state: StillState, viewport: Viewport): StillTransition {
  const next: StillState = {
    ...state,
    gesture: false,
    viewport: { zoom: clampZoom(viewport.zoom), panX: Number.isFinite(viewport.panX) ? viewport.panX : 0, panY: Number.isFinite(viewport.panY) ? viewport.panY : 0 },
    boxStale: state.image !== null ? true : state.boxStale,
  };
  return classify(next, 'gesture');
}

export function stillReducer(state: StillState, event: StillEvent): StillTransition {
  switch (event.type) {
    case 'acquire-requested':
      return acquire(state, event.kind);

    case 'acquire-finished': {
      const pending = state.pendingAcquire;
      if (pending === null || pending.token !== event.token || pending.stage !== 'picking') {
        // Superseded (cancelled loading, left the screen): its copy is deleted (Edge Cases).
        return { state, effects: event.result.type === 'image' ? [{ type: 'delete-file', path: event.result.uri }] : [] };
      }
      const result = event.result;
      if (result.type === 'cancel') return leaveIfEmpty({ ...state, pendingAcquire: null, phase: state.image === null ? state.phase : 'showing' });
      if (result.type === 'error') return none(openFailed(state));
      return {
        state: { ...state, pendingAcquire: { ...pending, stage: 'preparing' }, phase: state.image === null ? 'preparing' : state.phase },
        effects: [{ type: 'prepare', token: event.token, uri: result.uri }],
      };
    }

    case 'prepared': {
      const pending = state.pendingAcquire;
      if (pending === null || pending.token !== event.token) return { state, effects: [{ type: 'delete-file', path: event.image.path }] };
      const old = state.image;
      const next: StillState = {
        ...state,
        image: event.image,
        viewport: FIT_VIEWPORT,
        outcome: null,
        classifying: false,
        openFailed: false,
        pendingAcquire: null,
        gesture: false,
        boxStale: true,
        phase: 'showing',
      };
      const effects: StillEffect[] = [];
      if (old !== null) effects.push({ type: 'close-image', image: old }, { type: 'delete-file', path: old.path });
      effects.push({ type: 'open-image', image: event.image });
      const classified = classify(next, 'loaded');
      return { state: classified.state, effects: [...effects, ...classified.effects] };
    }

    case 'prepare-failed': {
      const pending = state.pendingAcquire;
      if (pending === null || pending.token !== event.token) return none(state);
      return none(openFailed(state));
    }

    case 'open-failed-dismissed':
      if (!state.openFailed) return none(state);
      return leaveIfEmpty({ ...state, openFailed: false });

    case 'loading-cancelled':
      if (state.pendingAcquire === null) return none(state);
      return leaveIfEmpty({ ...state, pendingAcquire: null, phase: state.image === null ? state.phase : 'showing' });

    case 'view-resized': {
      const { size, pixelRatio } = event;
      if (!(size.width > 0) || !(size.height > 0)) return none(state);
      const previous = state.viewSize;
      if (previous !== null && previous.width === size.width && previous.height === size.height && state.pixelRatio === pixelRatio) return none(state);
      const viewport = state.image !== null && previous !== null ? relayout(state.viewport, state.image, previous, size) : state.viewport;
      const next: StillState = { ...state, viewSize: size, pixelRatio, viewport, boxStale: state.image !== null ? true : state.boxStale };
      if (state.image === null || state.phase !== 'showing') return none(next);
      // The first layout after an image was prepared classifies it ('loaded'); later ones are resizes.
      return classify(next, previous === null ? 'loaded' : 'resize');
    }

    case 'gesture-started':
      if (state.image === null || state.gesture) return none(state);
      return none({ ...state, gesture: true });

    case 'gesture-ended':
    case 'viewport-set':
      if (state.image === null) return none({ ...state, gesture: false });
      return setViewport(state, event.viewport);

    case 'classifier-changed':
      if (event.classifierId === state.classifierId) return none(state);
      return classify({ ...state, classifierId: event.classifierId }, 'classifier');

    case 'opened':
      return none({ ...state, awayRoute: event.route });

    case 'focus-returned': {
      const away = state.awayRoute;
      const changed = event.settingsKey !== state.settingsKey;
      const next: StillState = { ...state, awayRoute: null, settingsKey: event.settingsKey };
      // Native re-classifies only after its own Settings screen (research §9, A-16); a changed
      // settings snapshot also re-classifies, wherever it changed.
      if (away === 'settings' || changed) return classify(next, 'settings');
      return none(next);
    }

    case 'classified': {
      if (event.seq !== state.latestSeq || !state.classifying) return none(state);
      return {
        state: { ...state, outcome: event.outcome, classifying: false, boxStale: false },
        effects: event.announcement !== '' ? [{ type: 'announce', text: event.announcement }] : [],
      };
    }

    case 'retry-tapped':
      return classify(state, 'retry');

    case 'take-picture-tapped':
      if (event.permission === 'granted') return acquire(state, 'camera');
      return none({ ...state, permissionOverlay: true });

    case 'permission-closed':
      return none({ ...state, permissionOverlay: false });

    case 'permission-granted':
      return acquire({ ...state, permissionOverlay: false }, 'camera');

    case 'live-tapped': {
      const effects: StillEffect[] = [];
      if (state.image !== null) effects.push({ type: 'close-image', image: state.image }, { type: 'delete-file', path: state.image.path });
      effects.push({ type: 'exit-to-live' });
      return { state: closed(state), effects };
    }
  }
}

export interface StillView {
  readonly image: StillImage | null;
  readonly viewport: Viewport;
  /** The box in frame pixels, with the frame size it belongs to; null when hidden. */
  readonly box: { readonly rect: Rect; readonly frameSize: Size } | null;
  /** The latest applied face outcome's lines; kept during a gesture and while a new request runs. */
  readonly lines: readonly string[];
  readonly accessibleText: string;
  /** "No face found…" text, or null. */
  readonly noFace: string | null;
  /** "Analysis unavailable" with a retry, no box (FR-027). */
  readonly analysisUnavailable: boolean;
  /** Fetching or opening an image: progress with Cancel, from the request until it is prepared (A-11). */
  readonly loading: boolean;
  /** "Couldn't open this image": a centred panel with no image, a banner over a kept image (A-25). */
  readonly openFailed: 'panel' | 'banner' | null;
  readonly permissionOverlay: boolean;
}

export function stillView(state: StillState, messages: Messages): StillView {
  const outcome = state.outcome;
  const face = outcome?.type === 'face' ? outcome : null;
  const boxVisible = face !== null && !state.gesture && !state.boxStale;
  return {
    image: state.image,
    viewport: state.viewport,
    box: boxVisible && face ? { rect: face.box, frameSize: face.frameSize } : null,
    lines: face?.lines ?? [],
    accessibleText: face?.accessibleText ?? '',
    noFace: outcome?.type === 'no-face' ? messages('still.noFace') : null,
    analysisUnavailable: outcome?.type === 'failed',
    // From the request on: while the picker is open its own UI covers this one; after it closes the
    // OS may still be fetching the file (an iCloud-only photo on iOS, with no system progress UI).
    loading: state.pendingAcquire !== null,
    openFailed: state.openFailed ? (state.image === null ? 'panel' : 'banner') : null,
    permissionOverlay: state.permissionOverlay,
  };
}
