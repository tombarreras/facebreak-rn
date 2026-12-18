// Face selection shared by the live pipeline and the golden runner (FR-012, FR-013, FR-041;
// data-model.md selectFace; research A-1, A-2).
import type { Rect } from '../geometry/face-box-expander.ts';
import { faceArea } from '../golden/census.ts';

/** ML Kit's minFaceSize (FR-012): passed to the detector, as native does. */
export const MIN_FACE_RATIO = 0.1;

function centreDistanceSquared(rect: Rect, frameWidth: number, frameHeight: number): number {
  const dx = (rect.left + rect.right) / 2 - frameWidth / 2;
  const dy = (rect.top + rect.bottom) / 2 - frameHeight / 2;
  return dx * dx + dy * dy;
}

/**
 * The face to analyse: faces narrower than `minFaceRatio × frameWidth` are dropped, the largest
 * area wins, an exact tie goes to the box centre nearest the frame centre, then to detector order.
 *
 * `minFaceRatio` defaults to 0: FR-012's minimum face size is ML Kit's own `minFaceSize` option
 * (head width / image width), which the detectors are given, exactly as native does. ML Kit can
 * return a face whose box is a little narrower than that ratio and native classifies it, so a box
 * filter here would drop faces native analyses (research A-1). Pass a ratio only for a detector
 * that has no such option.
 */
export function selectFace(faces: readonly Rect[], frameWidth: number, frameHeight: number, minFaceRatio: number = 0): Rect | null {
  const minWidth = minFaceRatio * frameWidth;
  let best: Rect | null = null;
  let bestArea = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const face of faces) {
    if (face.right - face.left < minWidth) continue;
    const area = faceArea(face);
    const distance = centreDistanceSquared(face, frameWidth, frameHeight);
    if (area > bestArea || (area === bestArea && distance < bestDistance)) {
      best = face;
      bestArea = area;
      bestDistance = distance;
    }
  }
  return best;
}
