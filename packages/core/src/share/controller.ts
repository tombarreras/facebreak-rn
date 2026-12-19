// The share controller (data-model.md § Share controller; FR-021 to FR-026, FR-029; research §9). A
// pure reducer: the double-tap guard, the clean-up (clear before compose, delete on failure), the
// failure message and the review-streak interaction are decisions here; the screen's hook only runs
// the effects and feeds results back as events carrying their token, so stale ones are ignored.
import type { ShareSnapshot } from './snapshot.ts';

export type SharePhase = 'idle' | 'composing' | 'sheet';
export type ShareOutcome = 'completed' | 'cancelled' | 'failed';

export interface ShareState {
  readonly phase: SharePhase;
  /** Increments per accepted tap. */
  readonly token: number;
  /** The share image handed off last (kept after the sheet closes, FR-026). */
  readonly currentFile: string | null;
  readonly lastOutcome: ShareOutcome | null;
  /** Increments on each failure: the banner's key (FR-023). */
  readonly failedNotice: number;
}

export const INITIAL_SHARE_STATE: ShareState = { phase: 'idle', token: 0, currentFile: null, lastOutcome: null, failedNotice: 0 };

export type ShareEvent =
  | { readonly type: 'tapped'; readonly snapshot: ShareSnapshot | null }
  | { readonly type: 'composed'; readonly token: number; readonly fileUri: string }
  /** `fileUri`: the planned path, whose (partial) file is deleted. */
  | { readonly type: 'compose-failed'; readonly token: number; readonly fileUri?: string }
  | { readonly type: 'handed-off'; readonly token: number; readonly outcome: 'completed' | 'cancelled' }
  | { readonly type: 'hand-off-failed'; readonly token: number };

export type ShareEffect =
  /** Review streak reset (FR-029, A-17). */
  | { readonly type: 'interaction' }
  /** Delete every file in cache/share (FR-026). */
  | { readonly type: 'clear-files' }
  | { readonly type: 'compose'; readonly token: number; readonly snapshot: ShareSnapshot }
  | { readonly type: 'hand-off'; readonly token: number; readonly fileUri: string }
  | { readonly type: 'delete-file'; readonly fileUri: string }
  /** Once per failure (FR-023). */
  | { readonly type: 'show-failed' };

export interface ShareTransition {
  readonly state: ShareState;
  readonly effects: ShareEffect[];
}

const none = (state: ShareState): ShareTransition => ({ state, effects: [] });

function failed(state: ShareState, fileUri: string | null | undefined): ShareTransition {
  return {
    state: { ...state, phase: 'idle', currentFile: null, lastOutcome: 'failed', failedNotice: state.failedNotice + 1 },
    effects: [...(fileUri ? [{ type: 'delete-file' as const, fileUri }] : []), { type: 'show-failed' }],
  };
}

export function shareReducer(state: ShareState, event: ShareEvent): ShareTransition {
  switch (event.type) {
    case 'tapped': {
      // A disabled control does nothing (FR-003); a share in progress ignores taps (FR-021).
      if (event.snapshot === null || state.phase !== 'idle') return none(state);
      const token = state.token + 1;
      return {
        state: { ...state, phase: 'composing', token, currentFile: null },
        effects: [{ type: 'interaction' }, { type: 'clear-files' }, { type: 'compose', token, snapshot: event.snapshot }],
      };
    }
    case 'composed':
      if (state.phase !== 'composing' || event.token !== state.token) return none(state);
      return { state: { ...state, phase: 'sheet', currentFile: event.fileUri }, effects: [{ type: 'hand-off', token: event.token, fileUri: event.fileUri }] };
    case 'compose-failed':
      if (state.phase !== 'composing' || event.token !== state.token) return none(state);
      return failed(state, event.fileUri);
    case 'handed-off':
      if (state.phase !== 'sheet' || event.token !== state.token) return none(state);
      // Completed or dismissed: nothing is shown (FR-022); the file stays for late readers (FR-026).
      return none({ ...state, phase: 'idle', lastOutcome: event.outcome });
    case 'hand-off-failed':
      if (state.phase !== 'sheet' || event.token !== state.token) return none(state);
      return failed(state, state.currentFile);
  }
}

/** Composing or the sheet is open: the control reports busy and ignores taps (A-11). */
export function shareBusy(state: ShareState): boolean {
  return state.phase !== 'idle';
}
