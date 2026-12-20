// The share hook (005 contracts/share-ui.md § Hook): one per screen. Runs the core's shareReducer
// effects in order on the adapters; every result comes back as an event carrying its token, so stale
// ones are dropped by the reducer. The snapshot is built by the screen at the tap and passed in
// (FR-005): nothing here reads screen state later.
import type { InteractionSink, Messages, ShareEffect, ShareEvent, ShareSnapshot, ShareState, ShareTarget } from '@facebreak/core';
import { INITIAL_SHARE_STATE, SHARE_MIME_TYPE, shareBusy, shareReducer } from '@facebreak/core';
import { useCallback, useEffect, useState } from 'react';

import { logDeveloperDetail } from '../../adapters/dev-log';
import type { ShareComposer } from '../../adapters/share/share-composer';
import type { ShareFiles } from '../../adapters/share/share-files';

export interface UseShareDeps {
  readonly composer: ShareComposer;
  readonly target: ShareTarget;
  readonly files: ShareFiles;
  readonly interactions: InteractionSink;
  readonly messages: Messages;
  /** Live: share-started / share-ended around the hand-off (A-13). */
  readonly onSheetChange?: (open: boolean) => void;
}

export interface ShareHandle {
  /** Composing or the sheet is open: taps are ignored (FR-021, A-11). */
  readonly busy: boolean;
  /** Increments on each failure: the banner's key (FR-023). */
  readonly failedNotice: number;
  share(snapshot: ShareSnapshot | null): void;
}

/** Runs the reducer and its effects; outlives the screen so a share in flight finishes (contracts § Hook). */
export class ShareRunner {
  private current: ShareState = INITIAL_SHARE_STATE;

  constructor(
    private deps: UseShareDeps,
    private readonly onState: (state: ShareState) => void,
  ) {}

  /** The latest render's dependencies; effects started earlier use them when they finish. */
  update(deps: UseShareDeps): void {
    this.deps = deps;
  }

  get state(): ShareState {
    return this.current;
  }

  readonly dispatch = (event: ShareEvent): void => {
    const { state, effects } = shareReducer(this.current, event);
    if (state !== this.current) {
      this.current = state;
      this.onState(state);
    }
    for (const effect of effects) this.run(effect);
  };

  private run(effect: ShareEffect): void {
    const deps = this.deps;
    switch (effect.type) {
      case 'interaction':
        try {
          deps.interactions.nonClassifierInteraction();
        } catch {
          // The review streak must never stop a share.
        }
        return;
      case 'clear-files':
        try {
          deps.files.clear();
        } catch {
          // The cold-start sweep removes what is left.
        }
        return;
      case 'compose': {
        const { token, snapshot } = effect;
        let planned: string | undefined;
        try {
          planned = deps.files.pathFor(token);
          deps.composer.compose(snapshot, token).then(
            (fileUri) => this.dispatch({ type: 'composed', token, fileUri }),
            (error: unknown) => {
              // 008 FR-024: the user sees share.failed; the detail goes to the local log only.
              logDeveloperDetail('share', error);
              this.dispatch({ type: 'compose-failed', token, ...(planned !== undefined ? { fileUri: planned } : {}) });
            },
          );
        } catch (error) {
          logDeveloperDetail('share', error);
          this.dispatch({ type: 'compose-failed', token, ...(planned !== undefined ? { fileUri: planned } : {}) });
        }
        return;
      }
      case 'hand-off': {
        const { token, fileUri } = effect;
        const sheet = (open: boolean) => {
          try {
            deps.onSheetChange?.(open);
          } catch {
            // Only the live screen's pause flag depends on it.
          }
        };
        sheet(true);
        let handOff: Promise<'completed' | 'cancelled'>;
        try {
          handOff = deps.target.share({ fileUri, mimeType: SHARE_MIME_TYPE, chooserTitle: deps.messages('share.chooserTitle') });
        } catch (error) {
          handOff = Promise.reject(error instanceof Error ? error : new Error(String(error)));
        }
        handOff.then(
          (outcome) => {
            sheet(false);
            this.dispatch({ type: 'handed-off', token, outcome });
          },
          (error: unknown) => {
            logDeveloperDetail('share', error);
            sheet(false);
            this.dispatch({ type: 'hand-off-failed', token });
          },
        );
        return;
      }
      case 'delete-file':
        try {
          deps.files.delete(effect.fileUri);
        } catch {
          // The next share or the cold-start sweep removes it.
        }
        return;
      case 'show-failed':
        // The state's failedNotice changed; the banner is keyed by it.
        return;
    }
  }
}

export function useShare(deps: UseShareDeps): ShareHandle {
  const [state, setState] = useState<ShareState>(INITIAL_SHARE_STATE);
  const [runner] = useState(() => new ShareRunner(deps, setState));
  useEffect(() => {
    runner.update(deps);
  });
  const share = useCallback((snapshot: ShareSnapshot | null) => runner.dispatch({ type: 'tapped', snapshot }), [runner]);
  return { busy: shareBusy(state), failedNotice: state.failedNotice, share };
}
