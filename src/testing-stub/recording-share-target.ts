// Production replacement for src/testing/recording-share-target.ts (metro.config.js, 001 research
// A-34). Same exports; passes the system target and the composer through and records nothing.
import type { ShareRequest, ShareTarget } from '@facebreak/core';

import type { ShareComposer } from '../adapters/share/share-composer';
import type { ShareScriptStep } from '../adapters/launch-args';
import type { ShareRecordSnapshot, ShareTestSetup } from '../ui/share/share-environment';

/** Not the test-only marker: production bundles must never contain it. */
export const RECORDING_SHARE_TARGET_KIND = 'recording-share-target-stub';

export const EMPTY_SHARE_RECORD: ShareRecordSnapshot = { count: 0, attachments: 'images=0 texts=0', outcome: 'none', frameMatch: 'n/a', lastMs: null };

export function attachmentsOf(_request: ShareRequest): string {
  return EMPTY_SHARE_RECORD.attachments;
}

export interface ShareTestOptions {
  readonly now?: () => number;
}

export function createShareTestSetup(_script: readonly ShareScriptStep[] | undefined, system: ShareTarget, _options: ShareTestOptions = {}): ShareTestSetup {
  return {
    kind: RECORDING_SHARE_TARGET_KIND,
    target: system,
    recorder: null,
    noteTap() {},
    wrapComposer(composer: ShareComposer) {
      return composer;
    },
  };
}
