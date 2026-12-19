// Renders the visible viewport of the open working copy to a Frame (004 contracts/still-screen.md §
// Lifecycle; research §3). The plan comes from the core; the pixels from the still-image module.
import type { Frame, Size, Viewport } from '@facebreak/core';
import { renderPlan, STILL_FILL } from '@facebreak/core';

import { renderViewport } from '../../../modules/still-image';

export const STILL_SOURCE_ID = 'still';

/** One RGBA frame of the viewport; rejects for a view with no area or a module failure (→ failed, FR-027). */
export async function renderStillFrame(handle: number, image: Size, view: Size, viewport: Viewport, pixelRatio: number, seq: number, now: () => number = Date.now): Promise<Frame> {
  const plan = renderPlan(image, view, viewport, pixelRatio);
  if (plan === null) throw new Error('renderStillFrame: the view has no area');
  const data = await renderViewport(handle, plan, STILL_FILL);
  return { width: plan.frameWidth, height: plan.frameHeight, data, sequence: seq, timestampMs: now(), sourceId: STILL_SOURCE_ID };
}
