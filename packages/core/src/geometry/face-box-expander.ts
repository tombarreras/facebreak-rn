// Port of the native FaceBoundingBoxExpander (research A-10). Kotlin Double.toInt() truncates
// toward zero and Int / Int is integer division; both are reproduced with Math.trunc.
import type { CropMode } from '../models/model-names.ts';

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export const rectWidth = (r: Rect) => r.right - r.left;
export const rectHeight = (r: Rect) => r.bottom - r.top;
const int = Math.trunc;
const rect = (left: number, top: number, right: number, bottom: number): Rect => ({ left, top, right, bottom });

function intersect(a: Rect, b: Rect): Rect {
  return rect(Math.max(a.left, b.left), Math.max(a.top, b.top), Math.min(a.right, b.right), Math.min(a.bottom, b.bottom));
}

function desiredSquare(face: Rect, cropToShoulders: boolean): Rect {
  const factor = 1.5;
  const d = Math.max(rectWidth(face), rectHeight(face));
  let left = int(face.left + int(rectWidth(face) / 2) - 0.5 * factor * d);
  const top = int(face.top + int(rectHeight(face) / 2) - 0.6 * factor * d);
  let width = int(factor * d);
  if (cropToShoulders) {
    left = int(face.left + int(rectWidth(face) / 2) - factor * d);
    width = int(2 * factor * d);
  }
  return rect(left, top, left + width, top + width);
}

export function topWithFaceCentered(faceTop: number, faceHeight: number, desiredTotalHeight: number): number {
  const desiredTop = faceTop - 0.6 * (desiredTotalHeight - faceHeight);
  return desiredTop < 0 ? 0 : int(desiredTop);
}

function squareByTrimmingBottom(r: Rect): Rect {
  return rect(r.left, r.top, r.right, r.top + rectWidth(r));
}

function squareByCenteringFaceVertically(r: Rect, face: Rect): Rect {
  const top = topWithFaceCentered(face.top, rectHeight(face), rectWidth(r));
  return rect(r.left, top, r.right, top + rectWidth(r));
}

/** The crop rectangle the native app uses for a detected face box and a model's crop mode. */
export function expandedBoundingBox(box: Rect, imageWidth: number, imageHeight: number, mode: CropMode): Rect {
  if (mode === 'eyes') {
    const h = rectHeight(box);
    const w = rectWidth(box);
    return rect(int(box.left + 0.15 * w), int(box.top + 0.2 * h), int(box.right - 0.15 * w), int(box.bottom - 0.5 * h));
  }
  const cropToShoulders = mode === 'shoulders';
  const desired = desiredSquare(box, cropToShoulders);
  const inter = intersect(desired, rect(0, 0, imageWidth, imageHeight));
  const iw = rectWidth(inter);
  const ih = rectHeight(inter);
  if (iw === ih) return inter;

  if (iw < ih) {
    if (cropToShoulders && 2 * (box.top - inter.top) + rectHeight(box) < iw) return squareByTrimmingBottom(inter);
    return squareByCenteringFaceVertically(inter, box);
  }

  // Wider than tall: try centring the face.
  const left = box.left + int(rectWidth(box) / 2) - int(ih / 2);
  if (left > inter.left && left + ih < inter.left + iw) return rect(left, inter.top, left + ih, inter.bottom);
  if (left < inter.left) return rect(inter.left, inter.top, inter.left + ih, inter.bottom);
  return rect(inter.left + iw - ih, inter.top, inter.right, inter.bottom);
}
