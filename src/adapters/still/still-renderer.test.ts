// The viewport renderer (tasks T017), with the still-image module's Jest mock.
import { FIT_VIEWPORT, renderPlan, renderReference } from '@facebreak/core';
import { encode } from 'fast-png';

import * as stillImage from '../../../modules/still-image';
import { renderStillFrame } from './still-renderer';

const mock = stillImage as unknown as typeof import('../../../modules/still-image/mock');

async function openGrid(): Promise<number> {
  const data = new Uint8Array(8 * 6 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([i % 256, 50, 100, 255], i);
  mock.fakeFiles.set('file:///src.png', encode({ width: 8, height: 6, data, channels: 4, depth: 8 }));
  await mock.prepareImage('file:///src.png', 'file:///cache/still/1.jpg', { maxSide: 4096, fill: '#444444', quality: 95 });
  return mock.openImage('file:///cache/still/1.jpg');
}

describe('renderStillFrame', () => {
  beforeEach(() => mock.resetStillImageMock());

  it('plans, renders and returns a still Frame of the plan size', async () => {
    const handle = await openGrid();
    const view = { width: 20, height: 30 };
    const frame = await renderStillFrame(handle, { width: 8, height: 6 }, view, FIT_VIEWPORT, 2, 5, () => 123);
    const plan = renderPlan({ width: 8, height: 6 }, view, FIT_VIEWPORT, 2);
    expect(frame).toMatchObject({ width: 40, height: 60, sequence: 5, timestampMs: 123, sourceId: 'still' });
    expect(frame.data.length).toBe(40 * 60 * 4);
    const image = mock.writtenImages.get('file:///cache/still/1.jpg');
    if (!plan || !image) throw new Error('setup');
    expect(frame.data).toEqual(renderReference(image, plan).data);
    expect(mock.renderViewport).toHaveBeenCalledWith(handle, plan, '#444444');
  });

  it('rejects for a view with no area', async () => {
    await expect(renderStillFrame(1, { width: 8, height: 6 }, { width: 0, height: 10 }, FIT_VIEWPORT, 1, 1)).rejects.toThrow(/no area/);
  });

  it('rejects when the module fails', async () => {
    await expect(renderStillFrame(99, { width: 8, height: 6 }, { width: 10, height: 10 }, FIT_VIEWPORT, 1, 1)).rejects.toMatchObject({ code: 'ERR_IMAGE_HANDLE' });
  });
});
