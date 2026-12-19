// What the live and still screens need to share (005 contracts/share-ui.md § Hook, § Adapters): the
// composer, the share target, the share files and the review-streak sink, made once per process so
// both screens share one recording target and one set of counts in test builds.
import type { InteractionSink, ShareTarget } from '@facebreak/core';

import type { ShareComposer } from '../../adapters/share/share-composer';
import type { ShareFiles } from '../../adapters/share/share-files';

/** What the test diagnostics show (contracts/test-launch.md § Share diagnostics). */
export interface ShareRecordSnapshot {
  /** Hand-offs recorded. */
  readonly count: number;
  /** `images=<n> texts=<n>` of the last request. */
  readonly attachments: string;
  readonly outcome: 'completed' | 'cancelled' | 'failed' | 'none';
  /** Live: the composed snapshot's frame is the one displayed at the tap; still: n/a. */
  readonly frameMatch: 'yes' | 'no' | 'n/a';
  /** Tap → hand-off, ms; null before the first hand-off. */
  readonly lastMs: number | null;
}

export interface ShareRecorder {
  readonly getSnapshot: () => ShareRecordSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
}

/** The test-only share surface (src/testing/recording-share-target.ts); its stub passes everything through. */
export interface ShareTestSetup {
  readonly kind: string;
  readonly target: ShareTarget;
  wrapComposer(composer: ShareComposer, pathFor?: (token: number) => string): ShareComposer;
  /** Called at the tap with the sequence of the frame displayed (null on the still screen). */
  noteTap(displayedSequence: number | null): void;
  /** Null in production and when no `shareScript` is set. */
  readonly recorder: ShareRecorder | null;
}

export interface ShareEnvironment {
  readonly composer: ShareComposer;
  readonly target: ShareTarget;
  readonly files: ShareFiles;
  readonly interactions: InteractionSink;
  /** Test builds: the tap's displayed frame (share-frame-match). */
  noteTap?(displayedSequence: number | null): void;
}

const unavailable = () => Promise.reject(new Error('share is not available'));

/** A screen environment without share (a test harness that leaves share out): every share fails quietly. */
export const NO_SHARE: ShareEnvironment = {
  composer: { compose: unavailable },
  target: { share: unavailable },
  files: { pathFor: () => '', clear: () => undefined, delete: () => undefined, count: () => 0 },
  interactions: { nonClassifierInteraction: () => undefined },
};
