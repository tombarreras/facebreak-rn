// Cameras present and the active lens (data-model.md CameraSet, Lens; FR-007 to FR-011; research A-15).

export type Lens = 'front' | 'back';

export interface CameraSet {
  readonly front: boolean;
  readonly back: boolean;
}

export const NO_CAMERAS: CameraSet = { front: false, back: false };

/** Front if present, else back, else null (FR-007). */
export function defaultLens(set: CameraSet): Lens | null {
  if (set.front) return 'front';
  if (set.back) return 'back';
  return null;
}

/** The lens switch is offered only with both cameras (FR-009). */
export function canSwitchLens(set: CameraSet): boolean {
  return set.front && set.back;
}

/** The front lens is mirrored, like a mirror (FR-008). */
export function isMirrored(lens: Lens | null): boolean {
  return lens === 'front';
}

/** The other lens. */
export function otherLens(lens: Lens): Lens {
  return lens === 'front' ? 'back' : 'front';
}

/**
 * The camera set from device positions ('front', 'back', 'external', 'unspecified'). An external
 * camera counts as a back camera (A-15); it is used only when no built-in back camera exists.
 */
export function cameraSetFromPositions(positions: readonly string[]): CameraSet {
  const front = positions.includes('front');
  const back = positions.includes('back') || positions.includes('external');
  return { front, back };
}

/** Whether the camera set has any camera. */
export function hasAnyCamera(set: CameraSet): boolean {
  return set.front || set.back;
}
