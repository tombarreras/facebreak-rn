// EXIF orientation → upright steps (research A-26). The table lives in the pure core
// (packages/core/src/still/orientation.ts) so the host golden test can check it against sharp;
// StillImageModule.kt builds its Matrix from the same table (postScale(-1, 1) when flipX, then
// postRotate(rotate)), and the module mock applies it with orientRgba.
export type { OrientationTransform } from '@facebreak/core';
export { ORIENTATION_TRANSFORMS, orientationTransform, orientRgba } from '@facebreak/core';
