// The production stub of the scripted image source (004 FR-020; tasks T019).
import type { ImageRequest, ImageSource, ImageSourceResult } from '@facebreak/core';

import { createImageSource, SCRIPTED_IMAGE_SOURCE_KIND } from './scripted-image-source';

describe('scripted-image-source stub', () => {
  it('always uses the production adapter and has no marker', async () => {
    const real: { acquire: jest.Mock<ReturnType<ImageSource['acquire']>, Parameters<ImageSource['acquire']>> } = { acquire: jest.fn((_request: ImageRequest): Promise<ImageSourceResult> => Promise.resolve({ type: 'cancel' } as const)) };
    const source = createImageSource({ library: 'age/pipeline-01', capture: 'error' }, real);
    await expect(source.acquire({ kind: 'library', saveToLibrary: false })).resolves.toEqual({ type: 'cancel' });
    await source.acquire({ kind: 'camera', saveToLibrary: false });
    expect(real.acquire).toHaveBeenCalledTimes(2);
    expect(source.requests).toEqual({ library: 1, camera: 1 });
    expect(source.libraryWrites).toBe(0);
    expect(source.missingFixtures).toBe(0);
    await source.acquire({ kind: 'library', saveToLibrary: true } as unknown as ImageRequest);
    expect(source.libraryWrites).toBe(1);
    expect(SCRIPTED_IMAGE_SOURCE_KIND).not.toMatch(/^FACEBREAK_/);
  });
});
