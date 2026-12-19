// The share composer (005 contracts/share-ui.md § Adapters; research §4 to §7): snapshot → measure the
// words once natively → compose in the core → draw and encode natively. Moves data only; every rule
// is in the core. Nothing is logged (FR-027); any throw rejects, and the hook maps it to
// compose-failed.
import type { ShareSnapshot } from '@facebreak/core';
import { composeShare, MEASURE_REFERENCE_PX, textMetricsFrom, textToMeasure } from '@facebreak/core';

import type { ComposedImage } from '../../../modules/share-image';
import { composeShareImage, measureText } from '../../../modules/share-image';
import { shareFilePath } from './share-files';

export interface ShareComposer {
  /** Writes the share image of `snapshot` for the tap `token`; resolves with its file:// URI. */
  compose(snapshot: ShareSnapshot, token: number): Promise<string>;
}

/** Writes the share image of `snapshot` to `dest` (also used by the golden runner's share mode). */
export async function composeShareFile(snapshot: ShareSnapshot, dest: string): Promise<ComposedImage> {
  const request = textToMeasure(snapshot);
  const metrics = textMetricsFrom(request, measureText(request.items, MEASURE_REFERENCE_PX));
  const composition = composeShare(snapshot, metrics);
  // Live: the classified frame's bytes (research §2); still: the module re-renders the working copy (§3).
  return composeShareImage(composition, dest, snapshot.source === 'live' ? snapshot.frame.data : undefined);
}

export function createShareComposer(pathFor: (token: number) => string = shareFilePath): ShareComposer {
  return {
    async compose(snapshot, token) {
      const dest = pathFor(token);
      await composeShareFile(snapshot, dest);
      return dest;
    },
  };
}
