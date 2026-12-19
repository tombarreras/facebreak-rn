// Test-only share target (005 contracts/test-launch.md § New launch argument, § Share diagnostics;
// FR-024, FR-028; research A-24). With a `shareScript`, each Share tap consumes one step instead of
// opening the system sheet: `complete`, `cancel`, `fail` (the hand-off rejects) or `compose-fail`
// (the composer writes a partial `.part` file, then throws). An exhausted script answers `complete`.
// Without a script the system target is used, still recorded. Production builds replace this module
// with src/testing-stub/recording-share-target.ts. Counts and times only: never image data or text.
import type { ShareRequest, ShareSnapshot, ShareTarget } from '@facebreak/core';
import { File } from 'expo-file-system';

import type { ShareComposer } from '../adapters/share/share-composer';
import type { ShareScriptStep } from '../adapters/launch-args';
import type { ShareRecorder, ShareRecordSnapshot, ShareTestSetup } from '../ui/share/share-environment';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const RECORDING_SHARE_TARGET_KIND = 'FACEBREAK_RECORDING_SHARE_TARGET';

export const EMPTY_SHARE_RECORD: ShareRecordSnapshot = { count: 0, attachments: 'images=0 texts=0', outcome: 'none', frameMatch: 'n/a', lastMs: null };

/** The request fields that carry the image; anything else would be an extra attachment (FR-020). */
const IMAGE_FIELDS: ReadonlySet<string> = new Set(['fileUri', 'mimeType', 'chooserTitle']);

export function attachmentsOf(request: ShareRequest): string {
  const images = typeof request.fileUri === 'string' && request.fileUri !== '' ? 1 : 0;
  const texts = Object.keys(request).filter((key) => !IMAGE_FIELDS.has(key)).length;
  return `images=${images} texts=${texts}`;
}

class Recorder implements ShareRecorder {
  private record: ShareRecordSnapshot = EMPTY_SHARE_RECORD;
  private readonly listeners = new Set<() => void>();

  getSnapshot = (): ShareRecordSnapshot => this.record;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  update(change: Partial<ShareRecordSnapshot>): void {
    this.record = { ...this.record, ...change };
    for (const listener of this.listeners) listener();
  }
}

export interface ShareTestOptions {
  /** Milliseconds, monotonic enough for tap → hand-off. */
  readonly now?: () => number;
}

/**
 * The share target, composer wrapper and recorder for one process (both screens share it).
 * `script` undefined: the system target, recorded.
 */
export function createShareTestSetup(script: readonly ShareScriptStep[] | undefined, system: ShareTarget, options: ShareTestOptions = {}): ShareTestSetup {
  const now = options.now ?? (() => Date.now());
  const steps = [...(script ?? [])];
  const recorder = new Recorder();
  let tapAt: number | null = null;
  let tapSequence: number | null = null;
  /** The step consumed by the composer for the share in flight (the hand-off uses it). */
  let pending: ShareScriptStep | null = null;
  let composedSequence: number | null | undefined;

  const nextStep = (): ShareScriptStep => steps.shift() ?? 'complete';

  const frameMatch = (): ShareRecordSnapshot['frameMatch'] => {
    if (composedSequence === undefined || composedSequence === null) return 'n/a';
    return composedSequence === tapSequence ? 'yes' : 'no';
  };

  const target: ShareTarget = {
    async share(request) {
      const step = script === undefined ? null : (pending ?? nextStep());
      pending = null;
      recorder.update({
        count: recorder.getSnapshot().count + 1,
        attachments: attachmentsOf(request),
        frameMatch: frameMatch(),
        lastMs: tapAt === null ? null : Math.max(0, Math.round(now() - tapAt)),
      });
      try {
        let outcome: 'completed' | 'cancelled';
        if (step === null) outcome = await system.share(request);
        else if (step === 'fail') throw new Error('share failed (shareScript)');
        else outcome = step === 'cancel' ? 'cancelled' : 'completed';
        recorder.update({ outcome });
        return outcome;
      } catch (error) {
        recorder.update({ outcome: 'failed' });
        throw error;
      }
    },
  };

  return {
    kind: RECORDING_SHARE_TARGET_KIND,
    target,
    recorder,
    noteTap(displayedSequence) {
      tapAt = now();
      tapSequence = displayedSequence;
    },
    wrapComposer(composer: ShareComposer, pathFor?: (token: number) => string): ShareComposer {
      return {
        async compose(snapshot: ShareSnapshot, token: number) {
          composedSequence = snapshot.source === 'live' ? snapshot.frame.sequence : null;
          pending = script === undefined ? null : nextStep();
          if (pending === 'compose-fail') {
            pending = null;
            recorder.update({ outcome: 'failed' });
            if (pathFor) await new File(`${pathFor(token)}.part`).write(new Uint8Array([0xff, 0xd8]));
            throw new Error('compose failed (shareScript)');
          }
          try {
            return await composer.compose(snapshot, token);
          } catch (error) {
            pending = null;
            recorder.update({ outcome: 'failed' });
            throw error;
          }
        },
      };
    },
  };
}
