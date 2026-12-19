// The share composer with the share-image module mock (005 contracts/share-ui.md § Adapters;
// research §3, §6, A-9; tasks T015).
import { MEASURE_REFERENCE_PX, renderPlan, SHARE_MAX_SIDE, textToMeasure } from '@facebreak/core';
import type { LiveShareSnapshot, StillShareSnapshot } from '@facebreak/core';

import * as shareImage from '../../../modules/share-image';
import { FAKE_CACHE_ROOT, fakeFs } from '../still/fake-file-system';
import { createShareComposer } from './share-composer';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../still/fake-file-system')>('../still/fake-file-system').fakeExpoFileSystem());

const mock = shareImage as unknown as typeof import('../../../modules/share-image/mock');

const base = {
  viewSize: { width: 360, height: 640 },
  pixelRatio: 2,
  classifierId: 'age',
  classifierName: 'Age',
  lines: ['Apparent age: 35'],
  framing: [{ key: 'framing.entertainment' as const, text: 'Just for fun!' }],
  headerTemplate: '{classifier} prediction brought to you by {logo}',
  style: { boxColor: '#00FF00', boxWidthPx: 5, textColor: '#FFFFFF', fontScale: 1 },
  direction: 'ltr' as const,
};

const frame = { width: 4, height: 3, data: new Uint8Array(48).fill(9), sequence: 5, timestampMs: 0, sourceId: 't' };
const live: LiveShareSnapshot = { ...base, source: 'live', frame, box: { left: 1, top: 1, right: 2, bottom: 2 }, mirrored: true };
const still: StillShareSnapshot = {
  ...base,
  source: 'still',
  image: { path: `${FAKE_CACHE_ROOT}still/1.jpg`, width: 600, height: 800 },
  viewport: { zoom: 1.5, panX: 10, panY: 0 },
  box: { left: 10, top: 10, right: 50, bottom: 60 },
  frameSize: { width: 720, height: 1280 },
};

describe('createShareComposer', () => {
  beforeEach(() => {
    mock.resetShareImageMock();
    fakeFs.reset();
  });

  it('measures once at MEASURE_REFERENCE_PX, composes and writes Paths.cache/share/<token>.jpg with the frame bytes (live)', async () => {
    const uri = await createShareComposer().compose(live, 3);
    expect(uri).toBe(`${FAKE_CACHE_ROOT}share/3.jpg`);
    expect(mock.measureText).toHaveBeenCalledTimes(1);
    expect(mock.measureText).toHaveBeenCalledWith(textToMeasure(live).items, MEASURE_REFERENCE_PX);
    expect(mock.composed).toHaveLength(1);
    const record = mock.composed[0]!;
    expect(record.destPath).toBe(uri);
    expect(record.frameRgba).toBe(frame.data);
    expect(record.composition.photo).toMatchObject({ kind: 'frame', width: 4, height: 3, mirrored: true });
    expect([record.composition.width, record.composition.height]).toEqual([720, 1280]);
    expect(fakeFs.files.has(uri)).toBe(true);
  });

  it('still: no frame bytes and a working-copy layer from renderPlan at SHARE_MAX_SIDE', async () => {
    await createShareComposer().compose(still, 1);
    const record = mock.composed[0]!;
    expect(record.frameRgba).toBeUndefined();
    const plan = renderPlan(still.image, still.viewSize, still.viewport, still.pixelRatio, SHARE_MAX_SIDE);
    expect(record.composition.photo).toEqual({ kind: 'working-copy', path: still.image.path, source: plan?.source, dest: plan?.dest });
  });

  it('rejects when the core or the module throws', async () => {
    await expect(createShareComposer().compose({ ...live, lines: [] }, 1)).rejects.toThrow();
    mock.composeShareImage.mockRejectedValueOnce(new Error('ERR_SHARE_WRITE'));
    await expect(createShareComposer().compose(live, 2)).rejects.toThrow('ERR_SHARE_WRITE');
  });

  it('logs nothing', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await createShareComposer().compose(live, 1);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    log.mockRestore();
    warn.mockRestore();
  });
});
