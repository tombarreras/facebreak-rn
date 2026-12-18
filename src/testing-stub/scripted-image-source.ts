// Production replacement for src/testing/scripted-image-source.ts (metro.config.js, 001 research
// A-34). Same exports: every request goes to the real picker; scripts are ignored (004 FR-020).
import type { ImageRequest, ImageSource, ImageSourceKind, ImageSourceResult } from '@facebreak/core';

/** Not the test-only marker: production bundles must never contain it. */
export const SCRIPTED_IMAGE_SOURCE_KIND = 'scripted-image-source-stub';

export interface ScriptOptions {
  readonly library?: string;
  readonly capture?: string;
}

export interface CountedImageSource extends ImageSource {
  readonly kind: string;
  readonly requests: Readonly<Record<ImageSourceKind, number>>;
  readonly libraryWrites: number;
}

export function createImageSource(_options: ScriptOptions, real: ImageSource): CountedImageSource {
  const requests: Record<ImageSourceKind, number> = { library: 0, camera: 0 };
  return {
    kind: SCRIPTED_IMAGE_SOURCE_KIND,
    requests,
    libraryWrites: 0,
    acquire(request: ImageRequest): Promise<ImageSourceResult> {
      requests[request.kind] += 1;
      return real.acquire(request);
    },
  };
}
