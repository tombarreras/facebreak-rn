// Live screen state: permission, cameras, lens, lifecycle and errors (data-model.md LiveScreenState,
// BottomBarEntry; contracts/catalogue.md § Bottom bar and top bar; research §7, A-14, A-25).
import { DEFAULT_CLASSIFIER_ID } from '../classifiers/definition.ts';
import type { FrameSourceError } from '../frames/frame-source.ts';
import type { CameraSet, Lens } from './lens.ts';
import { canSwitchLens, defaultLens, hasAnyCamera, otherLens } from './lens.ts';
import type { PermissionStatus } from './permission.ts';

export interface LiveScreenState {
  readonly permission: PermissionStatus;
  /** 'unknown' until the camera list arrives. */
  readonly cameras: CameraSet | 'unknown';
  readonly lens: Lens | null;
  /** Continue was tapped on the explanation (this session only, A-7). */
  readonly explanationAcknowledged: boolean;
  /** The system permission prompt is showing. */
  readonly requesting: boolean;
  readonly foreground: boolean;
  /** False while another screen covers this one (FR-036). */
  readonly focused: boolean;
  readonly sourceError: FrameSourceError | null;
  readonly analysisError: boolean;
  readonly classifierId: string;
  /** 005: the share sheet is open (A-13). */
  readonly sharing: boolean;
  /** 005: the app went to the background while the share sheet was open; the next camera restart keeps the averaging window (A-13). */
  readonly pausedForShare: boolean;
}

export const INITIAL_LIVE_SCREEN_STATE: LiveScreenState = {
  permission: 'not-asked',
  cameras: 'unknown',
  lens: null,
  explanationAcknowledged: false,
  requesting: false,
  foreground: true,
  focused: true,
  sourceError: null,
  analysisError: false,
  classifierId: DEFAULT_CLASSIFIER_ID,
  sharing: false,
  pausedForShare: false,
};

export type LiveScreenEvent =
  | { readonly type: 'cameras-detected'; readonly cameras: CameraSet }
  | { readonly type: 'permission-checked'; readonly permission: PermissionStatus }
  | { readonly type: 'continue-tapped' }
  | { readonly type: 'permission-answered'; readonly permission: PermissionStatus }
  | { readonly type: 'ask-again-tapped' }
  | { readonly type: 'open-settings-tapped' }
  | { readonly type: 'app-foreground' }
  | { readonly type: 'app-background' }
  | { readonly type: 'focus' }
  | { readonly type: 'blur' }
  | { readonly type: 'switch-lens' }
  | { readonly type: 'source-error'; readonly error: FrameSourceError }
  | { readonly type: 'analysis-error' }
  | { readonly type: 'analysis-recovered' }
  | { readonly type: 'retry-tapped' }
  | { readonly type: 'classifier-selected'; readonly classifierId: string }
  /** 005: the share sheet opens / closes (A-13). */
  | { readonly type: 'share-started' }
  | { readonly type: 'share-ended' }
  /** 005: the camera restart after a share pause kept the window; the flag is cleared. */
  | { readonly type: 'share-pause-resumed' };

export type LiveScreenMode =
  | 'no-camera'
  | 'checking'
  | 'explain'
  | 'requesting'
  | 'denied'
  | 'permanently-denied'
  | 'paused'
  | 'camera-unavailable'
  | 'analysis-unavailable'
  | 'live';

export function liveScreenReducer(state: LiveScreenState, event: LiveScreenEvent): LiveScreenState {
  switch (event.type) {
    case 'cameras-detected': {
      const lens = state.lens !== null && (state.lens === 'front' ? event.cameras.front : event.cameras.back) ? state.lens : defaultLens(event.cameras);
      return { ...state, cameras: event.cameras, lens };
    }
    case 'permission-checked':
      return { ...state, permission: event.permission };
    case 'continue-tapped':
      if (screenMode(state) !== 'explain') return state;
      return { ...state, explanationAcknowledged: true, requesting: true };
    case 'permission-answered':
      return { ...state, permission: event.permission, requesting: false };
    case 'ask-again-tapped':
      // A-7: straight to the system prompt; the explanation was already read.
      if (state.permission !== 'denied' || state.requesting) return state;
      return { ...state, requesting: true };
    case 'open-settings-tapped':
      return state;
    case 'app-foreground':
      return state.foreground ? state : { ...state, foreground: true };
    case 'app-background':
      if (!state.foreground) return state;
      return { ...state, foreground: false, pausedForShare: state.pausedForShare || state.sharing };
    case 'focus':
      return state.focused ? state : { ...state, focused: true };
    case 'blur':
      return state.focused ? { ...state, focused: false } : state;
    case 'switch-lens':
      if (state.cameras === 'unknown' || !canSwitchLens(state.cameras) || state.lens === null) return state;
      return { ...state, lens: otherLens(state.lens) };
    case 'source-error':
      return { ...state, sourceError: event.error };
    case 'analysis-error':
      return state.analysisError ? state : { ...state, analysisError: true };
    case 'analysis-recovered':
      return state.analysisError ? { ...state, analysisError: false } : state;
    case 'retry-tapped':
      return { ...state, sourceError: null, analysisError: false };
    case 'classifier-selected':
      return state.classifierId === event.classifierId ? state : { ...state, classifierId: event.classifierId };
    case 'share-started':
      return state.sharing ? state : { ...state, sharing: true };
    case 'share-ended':
      return state.sharing ? { ...state, sharing: false } : state;
    case 'share-pause-resumed':
      return state.pausedForShare ? { ...state, pausedForShare: false } : state;
  }
}

/** 005 A-13: the camera restart that follows a share pause does not reset the pipeline. */
export function resumeKeepsWindow(state: LiveScreenState): boolean {
  return state.pausedForShare;
}

/** The screen to show (data-model.md, "Derived mode"); the first matching row wins. */
export function screenMode(state: LiveScreenState): LiveScreenMode {
  if (state.cameras !== 'unknown' && !hasAnyCamera(state.cameras)) return 'no-camera';
  if (state.cameras === 'unknown') return 'checking';
  if (state.permission === 'not-asked' && !state.requesting) return 'explain';
  if (state.requesting) return 'requesting';
  if (state.permission === 'denied') return 'denied';
  if (state.permission === 'permanently-denied') return 'permanently-denied';
  if (!state.foreground || !state.focused) return 'paused';
  if (state.sourceError !== null) return 'camera-unavailable';
  if (state.analysisError) return 'analysis-unavailable';
  return 'live';
}

/** The camera runs only in these modes; entering them is a (re)start that resets the pipeline (FR-018). */
export function shouldRunCamera(state: LiveScreenState): boolean {
  const mode = screenMode(state);
  return mode === 'live' || mode === 'analysis-unavailable';
}

/** Entry points compiled into the app (src/config/built-features.ts). */
export type BuiltFeature = 'gallery' | 'take-picture' | 'share' | 'premium-status' | 'settings';

/** `live` is the still screen's way back (004 FR-008). */
export type BottomBarEntryId = 'live' | 'gallery' | 'take-picture' | 'classifier-picker' | 'switch-lens' | 'share';

export interface BottomBarEntry {
  readonly id: BottomBarEntryId;
  readonly visible: boolean;
}

export type TopBarEntryId = 'premium-status' | 'settings';

export interface TopBarEntry {
  readonly id: TopBarEntryId;
  readonly visible: boolean;
}

/** Every bottom-bar entry in FR-033 order, with its visibility (FR-006, FR-009, FR-034; A-14). */
export function bottomBarEntries(state: LiveScreenState, built: ReadonlySet<BuiltFeature>): BottomBarEntry[] {
  const cameraRunning = shouldRunCamera(state);
  const canSwitch = state.cameras !== 'unknown' && canSwitchLens(state.cameras);
  return [
    { id: 'gallery', visible: built.has('gallery') },
    { id: 'take-picture', visible: built.has('take-picture') && cameraRunning },
    { id: 'classifier-picker', visible: true },
    { id: 'switch-lens', visible: canSwitch && cameraRunning },
    { id: 'share', visible: built.has('share') && cameraRunning },
  ];
}

/** Top-bar entries: shown only when their feature is built (FR-033, FR-034). */
export function topBarEntries(built: ReadonlySet<BuiltFeature>): TopBarEntry[] {
  return [
    { id: 'premium-status', visible: built.has('premium-status') },
    { id: 'settings', visible: built.has('settings') },
  ];
}
