// The scripted image source (004 contracts/image-source.md § Test adapter; tasks T019).
import type { ImageRequest, ImageSource, ImageSourceResult } from '@facebreak/core';

import { FAKE_CACHE_ROOT, fakeFs } from '../adapters/still/fake-file-system';
import { createImageSource, SCRIPTED_IMAGE_SOURCE_KIND } from './scripted-image-source';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../adapters/still/fake-file-system')>('../adapters/still/fake-file-system').fakeExpoFileSystem());
jest.mock('./fixtures.generated', () => ({
  FIXTURE_ASSETS: { 'age/pipeline-01': [11], 'still/exif-6': [12] },
  FIXTURE_INLINE: { 'still/corrupt': { extension: 'jpg', base64: '/9j/AAEC' } },
}));
jest.mock('../adapters/assets/bundled-file', () => ({
  bundledFileUri: jest.fn((id: number) => Promise.resolve(id === 11 ? 'file:///bundle/age-pipeline-01.png' : 'file:///bundle/exif-6.jpg')),
}));

const real: { acquire: jest.Mock<ReturnType<ImageSource['acquire']>, Parameters<ImageSource['acquire']>> } = { acquire: jest.fn((_request: ImageRequest): Promise<ImageSourceResult> => Promise.resolve({ type: 'image', uri: 'file:///real.jpg', origin: 'library' } as const)) };
const library = { kind: 'library', saveToLibrary: false } as const;
const camera = { kind: 'camera', saveToLibrary: false } as const;

describe('createImageSource (scripted)', () => {
  beforeEach(() => {
    fakeFs.reset();
    fakeFs.files.set('file:///bundle/age-pipeline-01.png', new Uint8Array([1, 2]));
    fakeFs.files.set('file:///bundle/exif-6.jpg', new Uint8Array([3]));
    real.acquire.mockClear();
  });

  it('carries the release-guard marker', () => {
    expect(SCRIPTED_IMAGE_SOURCE_KIND).toBe('FACEBREAK_SCRIPTED_IMAGE_SOURCE');
    expect(createImageSource({}, real).kind).toBe('FACEBREAK_SCRIPTED_IMAGE_SOURCE');
  });

  it('with no script, the real adapter is used', async () => {
    const source = createImageSource({}, real);
    await expect(source.acquire(library)).resolves.toEqual({ type: 'image', uri: 'file:///real.jpg', origin: 'library' });
    expect(real.acquire).toHaveBeenCalledWith(library);
  });

  it('each request takes the next step; fixtures are copied into the picker cache', async () => {
    const source = createImageSource({ library: 'age/pipeline-01,cancel,error,still/exif-6' }, real);
    await expect(source.acquire(library)).resolves.toEqual({ type: 'image', uri: `${FAKE_CACHE_ROOT}ImagePicker/scripted-1.png`, origin: 'fixture' });
    expect(fakeFs.files.get(`${FAKE_CACHE_ROOT}ImagePicker/scripted-1.png`)).toEqual(new Uint8Array([1, 2]));
    await expect(source.acquire(library)).resolves.toEqual({ type: 'cancel' });
    await expect(source.acquire(library)).resolves.toMatchObject({ type: 'error', reason: 'failed' });
    await expect(source.acquire(library)).resolves.toEqual({ type: 'image', uri: `${FAKE_CACHE_ROOT}ImagePicker/scripted-2.jpg`, origin: 'fixture' });
    // Exhausted → cancel.
    await expect(source.acquire(library)).resolves.toEqual({ type: 'cancel' });
    expect(real.acquire).not.toHaveBeenCalled();
  });

  it('an inline fixture (still/corrupt) is written from its bytes', async () => {
    const source = createImageSource({ library: 'still/corrupt' }, real);
    await expect(source.acquire(library)).resolves.toEqual({ type: 'image', uri: `${FAKE_CACHE_ROOT}ImagePicker/scripted-1.jpg`, origin: 'fixture' });
    expect(fakeFs.files.get(`${FAKE_CACHE_ROOT}ImagePicker/scripted-1.jpg`)).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]));
  });

  it('a fixture not bundled → error failed naming the fixture', async () => {
    const source = createImageSource({ capture: 'emotions/pipeline-99' }, real);
    const result = await source.acquire(camera);
    expect(result).toMatchObject({ type: 'error', reason: 'failed' });
    expect(result.type === 'error' ? result.message : '').toContain('emotions/pipeline-99');
  });

  it('counts requests per kind; requests built by the core ask for no library write', async () => {
    const source = createImageSource({ capture: 'age/pipeline-01' }, real);
    await source.acquire(camera);
    await source.acquire(library);
    await source.acquire(library);
    expect(source.requests).toEqual({ library: 2, camera: 1 });
    expect(source.libraryWrites).toBe(0);
    expect(real.acquire).toHaveBeenCalledTimes(2);
  });

  it('libraryWrites counts, at runtime, any request asking for a library write (SC-006 diagnostic can fail)', async () => {
    const source = createImageSource({ capture: 'age/pipeline-01,cancel' }, real);
    await source.acquire({ kind: 'library', saveToLibrary: true } as unknown as ImageRequest);
    await source.acquire({ kind: 'camera' } as unknown as ImageRequest);
    await source.acquire(camera);
    expect(source.libraryWrites).toBe(2);
  });

  it('missingFixtures counts scripted fixtures not bundled, and nothing else (still-large skip)', async () => {
    const source = createImageSource({ library: 'age/pipeline-01,still/50mp,cancel,error,still/corrupt,still/50mp' }, real);
    for (let n = 0; n < 6; n += 1) await source.acquire(library);
    expect(source.missingFixtures).toBe(2);
  });

  it('a bundled fixture whose copy fails is an error, but not a missing fixture', async () => {
    fakeFs.files.delete('file:///bundle/age-pipeline-01.png');
    const source = createImageSource({ library: 'age/pipeline-01' }, real);
    const result = await source.acquire(library);
    if (result.type === 'image') throw new Error(`expected the copy to fail, got ${result.uri}`);
    expect(source.missingFixtures).toBe(0);
  });
});
