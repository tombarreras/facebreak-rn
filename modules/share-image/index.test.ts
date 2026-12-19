// The real JS wrapper with the native module mocked, and the Jest mock's behaviour
// (contracts/share-image-module.md; tasks T012).
import type { ShareComposition } from '@facebreak/core';

import { FAKE_CACHE_ROOT, fakeFs } from '../../src/adapters/still/fake-file-system';
import * as mock from './mock';
import { composeShareImage, compositionJson, measureText, ShareImageError } from './index';

const mockNative = { measureText: jest.fn(), composeShareImage: jest.fn() };
jest.mock('expo', () => ({ requireNativeModule: jest.fn(() => mockNative) }));
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../src/adapters/still/fake-file-system')>('../../src/adapters/still/fake-file-system').fakeExpoFileSystem());

const DEST = `${FAKE_CACHE_ROOT}share/1.jpg`;

function composition(overrides: Partial<ShareComposition> = {}): ShareComposition {
  return {
    width: 4,
    height: 3,
    background: '#444444',
    photo: { kind: 'frame', width: 2, height: 2, dest: { left: 0, top: 0, right: 4, bottom: 3 }, mirrored: false },
    box: null,
    bands: [],
    texts: [{ role: 'logo', text: 'FaceBreak', x: 1, baseline: 2, size: 10, color: '#FFFFFF', weight: 'regular', italic: true, align: 'left', shadow: null, group: 0 }],
    quality: 100,
    ...overrides,
  };
}

const WORKING: ShareComposition['photo'] = { kind: 'working-copy', path: `${FAKE_CACHE_ROOT}still/1.jpg`, source: null, dest: null };

async function inputError(promise: Promise<unknown>) {
  await expect(promise).rejects.toBeInstanceOf(ShareImageError);
  await expect(promise).rejects.toMatchObject({ code: 'ERR_SHARE_INPUT' });
}

describe('modules/share-image wrapper', () => {
  beforeEach(() => {
    for (const fn of Object.values(mockNative)) fn.mockReset();
  });

  it.each([
    [0, 3],
    [4, 0],
    [4097, 3],
    [4, 4097],
    [1.5, 3],
  ])('rejects a %px%p composition with ERR_SHARE_INPUT before calling native', async (width, height) => {
    await inputError(composeShareImage(composition({ width, height, photo: WORKING }), DEST));
    expect(mockNative.composeShareImage).not.toHaveBeenCalled();
  });

  it('rejects a frame photo with missing or wrongly sized RGBA bytes', async () => {
    await inputError(composeShareImage(composition(), DEST));
    await inputError(composeShareImage(composition(), DEST, new Uint8Array(15)));
    expect(mockNative.composeShareImage).not.toHaveBeenCalled();
  });

  it.each([`${FAKE_CACHE_ROOT}still/1.jpg`, 'file:///sdcard/Pictures/1.jpg', 'content://media/1', `${FAKE_CACHE_ROOT}share/../still/1.jpg`])('rejects destination %s', async (dest) => {
    await inputError(composeShareImage(composition({ photo: WORKING }), dest));
    expect(mockNative.composeShareImage).not.toHaveBeenCalled();
  });

  it('sends the composition as JSON with the frame bytes, and an empty buffer for a working copy', async () => {
    mockNative.composeShareImage.mockResolvedValue({ width: 4, height: 3, bytes: 99 });
    const rgba = new Uint8Array(16);
    await expect(composeShareImage(composition(), DEST, rgba)).resolves.toEqual({ width: 4, height: 3, bytes: 99 });
    expect(mockNative.composeShareImage).toHaveBeenCalledWith(compositionJson(composition()), DEST, rgba);
    const sent = JSON.parse((mockNative.composeShareImage.mock.calls as unknown[][])[0]?.[0] as string) as { texts: Record<string, unknown>[] };
    expect(Object.keys(sent.texts[0] ?? {}).sort()).toEqual(['align', 'baseline', 'color', 'italic', 'shadow', 'size', 'text', 'weight', 'x']);
    await composeShareImage(composition({ photo: WORKING }), DEST);
    expect((mockNative.composeShareImage.mock.calls as unknown[][])[1]?.[2]).toEqual(new Uint8Array(0));
  });

  it('rejects a native result whose size differs from the composition', async () => {
    mockNative.composeShareImage.mockResolvedValue({ width: 5, height: 3, bytes: 1 });
    await expect(composeShareImage(composition({ photo: WORKING }), DEST)).rejects.toMatchObject({ code: 'ERR_SHARE_RENDER' });
  });

  it('measureText sends the items as JSON and checks the result', () => {
    mockNative.measureText.mockReturnValue([10, 20]);
    const items = [
      { text: 'a', weight: 'regular' as const, italic: false },
      { text: 'b', weight: 'semibold' as const, italic: true },
    ];
    expect(measureText(items, 100)).toEqual([10, 20]);
    expect(mockNative.measureText).toHaveBeenCalledWith(JSON.stringify(items), 100);
    mockNative.measureText.mockReturnValue([1]);
    expect(() => measureText(items, 100)).toThrow(ShareImageError);
    expect(() => measureText(items, 0)).toThrow(/Invalid text size/);
    expect(measureText([], 100)).toEqual([]);
  });
});

describe('modules/share-image Jest mock', () => {
  beforeEach(() => {
    mock.resetShareImageMock();
    fakeFs.reset();
  });

  it('measures 0.55 × size × length, italic and semibold 5 % wider', () => {
    expect(
      mock.measureText(
        [
          { text: 'abcd', weight: 'regular', italic: false },
          { text: 'abcd', weight: 'semibold', italic: false },
          { text: 'abcd', weight: 'regular', italic: true },
        ],
        10,
      ),
    ).toEqual([22, 22 * 1.05, 22 * 1.05]);
  });

  it('validates like the wrapper, records the composition and writes one marker file', async () => {
    await expect(mock.composeShareImage(composition(), DEST)).rejects.toMatchObject({ code: 'ERR_SHARE_INPUT' });
    await expect(mock.composeShareImage(composition({ photo: WORKING }), `${FAKE_CACHE_ROOT}still/x.jpg`)).rejects.toMatchObject({ code: 'ERR_SHARE_INPUT' });
    expect(fakeFs.files.size).toBe(0);
    const c = composition({ photo: WORKING });
    await expect(mock.composeShareImage(c, DEST)).resolves.toEqual({ width: 4, height: 3, bytes: mock.MARKER_BYTES.length });
    expect(mock.composed).toEqual([{ composition: c, destPath: DEST, frameRgba: undefined }]);
    expect([...fakeFs.files.keys()]).toEqual([DEST]);
  });
});
