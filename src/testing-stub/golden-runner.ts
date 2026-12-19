// Production replacement for src/testing/golden-runner.ts (metro.config.js, research A-34).
// Same exports; every function throws.
import type { GoldenResults, ShareReferenceResults, StillOrientationResults } from '@facebreak/core';

const MESSAGE = 'The golden runner is not available in production builds.';

/** Not the test-only marker: production bundles must never contain FACEBREAK_GOLDEN_RUNNER. */
export const GOLDEN_RUNNER_MARKER = 'golden-runner-stub';
export const RESULTS_FILE = 'golden-results.json';
export const RUNTIME = 'react-native-fast-tflite 3.0.1';
export const DETECTOR_UNAVAILABLE = 'detector unavailable on iOS simulator';

export function goldenJobs(..._args: unknown[]): never {
  throw new Error(MESSAGE);
}

export function runGolden(..._args: unknown[]): Promise<GoldenResults> {
  return Promise.reject(new Error(MESSAGE));
}

export function createDeviceGoldenDeps(): Promise<never> {
  return Promise.reject(new Error(MESSAGE));
}

export function runStillOrientation(..._args: unknown[]): Promise<StillOrientationResults> {
  return Promise.reject(new Error(MESSAGE));
}

export function createDeviceStillOrientationDeps(): Promise<never> {
  return Promise.reject(new Error(MESSAGE));
}

export function runShareReferences(..._args: unknown[]): Promise<ShareReferenceResults> {
  return Promise.reject(new Error(MESSAGE));
}

export function createDeviceShareReferenceDeps(): Promise<never> {
  return Promise.reject(new Error(MESSAGE));
}
