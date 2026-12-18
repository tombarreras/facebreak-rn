// Jest mock of the local face-detector module (contracts/face-detector-module.md § Constraints).
// Returns no faces unless a test overrides it with detectFaces.mockResolvedValue(...).
import type { FaceBox, FaceDetectorOptions } from '../index';

export type { FaceBox, FaceDetectorOptions };

export const detectFaces = jest.fn((_rgba: Uint8Array, _width: number, _height: number, _options: FaceDetectorOptions): Promise<FaceBox[]> => Promise.resolve([]));
