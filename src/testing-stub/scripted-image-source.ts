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
  /** Requests asking for a library write (`saveToLibrary` other than the literal false), counted at runtime. */
  readonly libraryWrites: number;
  /** Always 0: production builds run no scripts. */
  readonly missingFixtures: number;
}

export function createImageSource(_options: ScriptOptions, real: ImageSource): CountedImageSource {
  const requests: Record<ImageSourceKind, number> = { library: 0, camera: 0 };
  let libraryWrites = 0;
  return {
    kind: SCRIPTED_IMAGE_SOURCE_KIND,
    requests,
    get libraryWrites() {
      return libraryWrites;
    },
    missingFixtures: 0,
    acquire(request: ImageRequest): Promise<ImageSourceResult> {
      requests[request.kind] += 1;
      if ((request as { readonly saveToLibrary?: unknown }).saveToLibrary !== false) libraryWrites += 1;
      return real.acquire(request);
    },
  };
}
