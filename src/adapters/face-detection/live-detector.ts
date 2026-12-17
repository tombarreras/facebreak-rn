// Binds the local face-detector module to the live pipeline's detectFaces port
// (contracts/face-detector-module.md). The native error message is never shown to the user: a
// rejection is a failed frame in the pipeline (Edge Cases).
import type { Frame, LiveSettings, Rect } from '@facebreak/core';
import { MIN_FACE_RATIO } from '@facebreak/core';

import { detectFaces } from '../../../modules/face-detector';

export type LiveDetector = (frame: Frame) => Promise<Rect[]>;

export function createLiveDetector(performanceMode: LiveSettings['performanceMode']): LiveDetector {
  return async (frame) => {
    const boxes = await detectFaces(frame.data, frame.width, frame.height, { performanceMode, minFaceSize: MIN_FACE_RATIO });
    return boxes.map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));
  };
}
