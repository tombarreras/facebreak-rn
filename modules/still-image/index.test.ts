// The real JS wrapper with the native module mocked, and the Jest mock's behaviour
// (contracts/still-image-module.md; tasks T013).
import { FIT_VIEWPORT, renderPlan, renderReference } from '@facebreak/core';
import { requireNativeModule } from 'expo';
import { encode } from 'fast-png';

import * as mock from './mock';
import { closeImage, openImage, prepareImage, renderViewport } from './index';

const mockNative = { prepareImage: jest.fn(), openImage: jest.fn(), renderViewport: jest.fn(), closeImage: jest.fn() };
jest.mock('expo', () => ({ requireNativeModule: jest.fn(() => mockNative) }));

const OPTIONS = { maxSide: 4096, fill: '#444444', quality: 95 };

function png(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number]): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(pixel(x, y), (y * width + x) * 4);
  return encode({ width, height, data, channels: 4, depth: 8 });
}

describe('modules/still-image wrapper', () => {
  beforeEach(() => {
    for (const fn of Object.values(mockNative)) fn.mockReset();
  });

  it('passes maxSide, fill and quality through to prepareImage', async () => {
    mockNative.prepareImage.mockResolvedValue({ width: 10, height: 20, extra: 1 });
    await expect(prepareImage('file:///a.jpg', 'file:///cache/still/1.jpg', OPTIONS)).resolves.toEqual({ width: 10, height: 20 });
    expect(requireNativeModule).toHaveBeenCalledWith('StillImage');
    expect(mockNative.prepareImage).toHaveBeenCalledWith('file:///a.jpg', 'file:///cache/still/1.jpg', OPTIONS);
  });

  it.each([
    [0, 10],
    [10, 0],
    [2049, 10],
    [10, 2049],
    [1.5, 10],
  ])('rejects a %px%p plan before calling native', async (frameWidth, frameHeight) => {
    await expect(renderViewport(1, { frameWidth, frameHeight, source: null, dest: null }, '#444444')).rejects.toThrow(/outside 1..2048/);
    expect(mockNative.renderViewport).not.toHaveBeenCalled();
  });

  it('sends the plan rectangles flat and checks the returned length', async () => {
    mockNative.renderViewport.mockResolvedValue(new Uint8Array(2 * 3 * 4));
    const plan = { frameWidth: 2, frameHeight: 3, source: { left: 0, top: 1, right: 2, bottom: 3 }, dest: { left: 0.5, top: 0, right: 2, bottom: 3 } };
    await expect(renderViewport(7, plan, '#444444')).resolves.toHaveLength(24);
    expect(mockNative.renderViewport).toHaveBeenCalledWith(7, 2, 3, [0, 1, 2, 3, 0.5, 0, 2, 3], '#444444');
    await renderViewport(7, { ...plan, source: null, dest: null }, '#444444');
    expect(mockNative.renderViewport).toHaveBeenLastCalledWith(7, 2, 3, [], '#444444');
  });

  it('accepts an ArrayBuffer or number array result', async () => {
    mockNative.renderViewport.mockResolvedValueOnce(new ArrayBuffer(4)).mockResolvedValueOnce([1, 2, 3, 4]);
    const plan = { frameWidth: 1, frameHeight: 1, source: null, dest: null };
    await expect(renderViewport(1, plan, '#444444')).resolves.toEqual(new Uint8Array(4));
    await expect(renderViewport(1, plan, '#444444')).resolves.toEqual(Uint8Array.from([1, 2, 3, 4]));
  });

  it('rejects a returned buffer of the wrong length', async () => {
    mockNative.renderViewport.mockResolvedValue(new Uint8Array(5));
    await expect(renderViewport(1, { frameWidth: 1, frameHeight: 1, source: null, dest: null }, '#444444')).rejects.toThrow(/expected 4 RGBA bytes/);
  });

  it('openImage and closeImage forward; closeImage is idempotent', async () => {
    mockNative.openImage.mockResolvedValue(3);
    mockNative.closeImage.mockResolvedValue(undefined);
    await expect(openImage('file:///cache/still/1.jpg')).resolves.toBe(3);
    await closeImage(3);
    await closeImage(3);
    expect(mockNative.closeImage).toHaveBeenCalledTimes(2);
  });
});

describe('modules/still-image Jest mock', () => {
  beforeEach(() => mock.resetStillImageMock());

  it('prepareImage decodes a PNG, applies the orientation table by file name and writes the destination', async () => {
    // 2 × 1: red then blue. Orientation 6 (rotate 90 clockwise) makes it 1 × 2: red on top.
    mock.fakeFiles.set('file:///cache/ImagePicker/rot.png', png(2, 1, (x) => (x === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255])));
    mock.fakeOrientations.set('rot.png', 6);
    await expect(mock.prepareImage('file:///cache/ImagePicker/rot.png', 'file:///cache/still/1.jpg', OPTIONS)).resolves.toEqual({ width: 1, height: 2 });
    const written = mock.writtenImages.get('file:///cache/still/1.jpg');
    expect(Array.from(written?.data ?? [])).toEqual([255, 0, 0, 255, 0, 0, 255, 255]);
    expect(mock.prepareImage).toHaveBeenCalledTimes(1);
  });

  it('caps the longest side at maxSide', async () => {
    mock.fakeFiles.set('file:///big.png', png(40, 20, () => [1, 2, 3, 255]));
    await expect(mock.prepareImage('file:///big.png', 'file:///cache/still/2.jpg', { ...OPTIONS, maxSide: 10 })).resolves.toEqual({ width: 10, height: 5 });
  });

  it('composites transparent pixels onto the fill (still/transparent, A-24)', async () => {
    mock.fakeFiles.set('file:///t.png', png(1, 1, () => [255, 0, 0, 0]));
    await mock.prepareImage('file:///t.png', 'file:///cache/still/3.jpg', OPTIONS);
    expect(Array.from(mock.writtenImages.get('file:///cache/still/3.jpg')?.data ?? [])).toEqual([68, 68, 68, 255]);
  });

  it.each([
    ['missing', undefined],
    ['empty', new Uint8Array(0)],
    ['corrupt', Uint8Array.from([1, 2, 3, 4, 5])],
  ])('a %s file rejects ERR_IMAGE_DECODE', async (_name, bytes) => {
    if (bytes) mock.fakeFiles.set('file:///bad.jpg', bytes);
    await expect(mock.prepareImage('file:///bad.jpg', 'file:///cache/still/4.jpg', OPTIONS)).rejects.toMatchObject({ code: 'ERR_IMAGE_DECODE' });
    expect(mock.writtenImages.has('file:///cache/still/4.jpg')).toBe(false);
  });

  it('renderViewport equals the reference renderer for the same plan', async () => {
    mock.fakeFiles.set('file:///g.png', png(8, 6, (x, y) => [x * 30, y * 40, 100, 255]));
    await mock.prepareImage('file:///g.png', 'file:///cache/still/5.jpg', OPTIONS);
    const handle = await mock.openImage('file:///cache/still/5.jpg');
    const plan = renderPlan({ width: 8, height: 6 }, { width: 10, height: 10 }, { ...FIT_VIEWPORT, zoom: 0.7 }, 1);
    if (!plan) throw new Error('plan');
    const image = mock.writtenImages.get('file:///cache/still/5.jpg');
    if (!image) throw new Error('image');
    await expect(mock.renderViewport(handle, plan, '#444444')).resolves.toEqual(renderReference(image, plan).data);
  });

  it('an unknown or closed handle rejects ERR_IMAGE_HANDLE; closeImage is idempotent', async () => {
    const plan = { frameWidth: 1, frameHeight: 1, source: null, dest: null };
    await expect(mock.renderViewport(99, plan, '#444444')).rejects.toMatchObject({ code: 'ERR_IMAGE_HANDLE' });
    mock.fakeFiles.set('file:///p.png', png(1, 1, () => [0, 0, 0, 255]));
    await mock.prepareImage('file:///p.png', 'file:///cache/still/6.jpg', OPTIONS);
    const handle = await mock.openImage('file:///cache/still/6.jpg');
    await mock.closeImage(handle);
    await mock.closeImage(handle);
    await expect(mock.renderViewport(handle, plan, '#444444')).rejects.toMatchObject({ code: 'ERR_IMAGE_HANDLE' });
  });
});
