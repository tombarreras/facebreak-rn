// The still session's effects (004 contracts/still-screen.md § Lifecycle; tasks T046, T080): the
// controller runs the reducer's effects on the module mock, a fake file system and fake ports.
import { STILL_FILL, WORKING_JPEG_QUALITY, WORKING_MAX_SIDE } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { AccessibilityInfo, PixelRatio } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { FAKE_CACHE_ROOT, fakeFs } from '../../adapters/still/fake-file-system';
import { StillScreen } from './StillScreen';
import { mock, pickedImage, settle, stillHarness, VIEW } from './test-support/still-env';
import type { StillHarness } from './test-support/still-env';
import { validPreparedSize } from './use-still-session';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../adapters/still/fake-file-system')>('../../adapters/still/fake-file-system').fakeExpoFileSystem());

const ui = (element: ReactElement) => <GestureHandlerRootView>{element}</GestureHandlerRootView>;

async function mountAndLayout(h: StillHarness, size: { width: number; height: number } = VIEW) {
  const onExit = jest.fn();
  const view = await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} />));
  await settle();
  await fireEvent(screen.getByTestId('still-image-area'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, ...size } } });
  await settle();
  return { view, onExit };
}

let announce: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  fakeFs.reset();
  mock.resetStillImageMock();
  jest.spyOn(PixelRatio, 'get').mockReturnValue(1);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('useStillSession / StillController (part 1)', () => {
  it('prepare → prepareImage(uri, cache/still/<token>.jpg, working options); the picker copy is deleted', async () => {
    const h = stillHarness();
    await mountAndLayout(h);
    const uri = pickedImage(1);
    await h.respond({ type: 'image', uri, origin: 'library' });
    await settle();
    expect(mock.prepareImage).toHaveBeenCalledWith(uri, `${FAKE_CACHE_ROOT}still/1.jpg`, { maxSide: WORKING_MAX_SIDE, fill: STILL_FILL, quality: WORKING_JPEG_QUALITY });
    expect(fakeFs.deleted).toContain(uri);
    expect(h.controller.store.getState().image).toMatchObject({ token: 1, path: `${FAKE_CACHE_ROOT}still/1.jpg`, width: 600, height: 800, origin: 'library' });
  });

  it("a file outside the app's cache is never deleted (FR-021)", async () => {
    const h = stillHarness();
    await mountAndLayout(h);
    const outside = 'file:///storage/emulated/0/DCIM/photo.png';
    mock.fakeFiles.set(outside, mock.fakeFiles.get(pickedImage(9)) ?? new Uint8Array());
    fakeFs.files.set(outside, new Uint8Array([1]));
    await h.respond({ type: 'image', uri: outside, origin: 'library' });
    await settle();
    expect(fakeFs.files.has(outside)).toBe(true);
    expect(fakeFs.deleted).not.toContain(outside);
  });

  it('an invalid prepared size or a prepareImage rejection → prepare-failed (open failed)', async () => {
    expect(validPreparedSize(1, WORKING_MAX_SIDE)).toBe(true);
    expect(validPreparedSize(0, 10)).toBe(false);
    expect(validPreparedSize(10, WORKING_MAX_SIDE + 1)).toBe(false);
    expect(validPreparedSize(1.5, 10)).toBe(false);
    const h = stillHarness();
    await mountAndLayout(h);
    mock.prepareImage.mockResolvedValueOnce({ width: 0, height: 10 });
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    expect(h.controller.store.getState().openFailed).toBe(true);
    expect(h.controller.store.getState().image).toBeNull();
  });

  it('classify renders the viewport and runs classifyStill with the shared models and detector (FR-025)', async () => {
    const h = stillHarness();
    await mountAndLayout(h);
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    expect(mock.renderViewport).toHaveBeenCalledTimes(1);
    const [, plan, fill] = mock.renderViewport.mock.calls[0] ?? [];
    expect(plan).toMatchObject({ frameWidth: VIEW.width, frameHeight: VIEW.height });
    expect(fill).toBe(STILL_FILL);
    expect(h.detect).toHaveBeenCalledWith(expect.objectContaining({ width: VIEW.width, height: VIEW.height, sourceId: 'still', sequence: 1 }));
    expect(h.loadModel).toHaveBeenCalledWith('AgeModel5');
    expect(h.controller.store.getState().outcome?.type).toBe('face');
  });

  it('a render rejection → failed (FR-027)', async () => {
    const h = stillHarness();
    await mountAndLayout(h);
    mock.renderViewport.mockRejectedValueOnce(new Error('render'));
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    expect(h.controller.store.getState().outcome).toEqual({ type: 'failed' });
    expect(announce).toHaveBeenCalledWith('Analysis unavailable', { queue: true });
  });

  it('a late result after the screen unmounts never throws and is dropped when superseded (Edge Cases)', async () => {
    const h = stillHarness();
    let finish: (faces: never[]) => void = () => undefined;
    h.detect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { view } = await mountAndLayout(h);
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    await act(async () => fireEvent.press(screen.getByTestId('bar-live')));
    await view.unmount();
    await act(async () => {
      finish([]);
      await Promise.resolve();
    });
    await settle();
    expect(h.controller.store.getState().outcome).toBeNull();
    expect(h.controller.store.getState().image).toBeNull();
  });

  it('metrics: pick confirmed → first result, with the injected clock (SC-001 CI bound)', async () => {
    let t = 1000;
    const h = stillHarness({ now: () => t });
    await mountAndLayout(h);
    t = 1000;
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    t = 1400;
    await act(async () => {
      h.controller.dispatch({ type: 'retry-tapped' });
      await Promise.resolve();
    });
    await settle();
    const snapshot = h.controller.metrics.snapshot();
    expect(snapshot.firstResultMs).toBe(0);
    expect(snapshot.requests).toBe(2);
    expect(h.controller.appliedSeq).toBe(2);
  });
});

describe('useStillSession (part 2, US5)', () => {
  it('re-mounting keeps the image, viewport, outcome and seq and classifies nothing new (FR-019)', async () => {
    const h = stillHarness();
    const { view } = await mountAndLayout(h);
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    const before = h.controller.store.getState();
    const runs = h.detect.mock.calls.length;
    await view.unmount();
    await mountAndLayout(h);
    const after = h.controller.store.getState();
    expect(after.image).toBe(before.image);
    expect(after.outcome).toBe(before.outcome);
    expect(after.latestSeq).toBe(before.latestSeq);
    expect(h.detect.mock.calls.length).toBe(runs);
    expect(h.acquire).toHaveBeenCalledTimes(1);
  });

  it('a new size (rotation) re-classifies once with the same image point centred (US5 AC2)', async () => {
    const h = stillHarness();
    const { view } = await mountAndLayout(h);
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    const seq = h.controller.store.getState().latestSeq;
    await view.unmount();
    await mountAndLayout(h, { width: 400, height: 300 });
    expect(h.controller.store.getState().latestSeq).toBe(seq + 1);
    expect(h.controller.store.getState().viewSize).toEqual({ width: 400, height: 300 });
  });
});

// 007 FR-021 (tasks T066): the still screen picks up a performance mode change made in Settings.
describe('useStillSession with the stored settings (007)', () => {
  it('a performance mode change in Settings re-classifies with that detector on return', async () => {
    const { SettingsController, MemoryPreferenceStore } = jest.requireActual<typeof import('@facebreak/core')>('@facebreak/core');
    const settings = new SettingsController({}, new MemoryPreferenceStore());
    const h = stillHarness({ settings });
    const createDetector = jest.spyOn(h.env.services, 'createDetector');
    const { view, onExit } = await mountAndLayout(h);
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    expect(createDetector).toHaveBeenLastCalledWith('fast');
    const seq = h.controller.store.getState().latestSeq;
    await act(async () => {
      h.controller.dispatch({ type: 'opened', route: 'settings' });
      await Promise.resolve();
    });
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused={false} />));
    await act(() => {
      settings.set('performanceMode', 'accurate');
    });
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused />));
    await settle();
    expect(h.controller.store.getState().latestSeq).toBeGreaterThan(seq);
    expect(createDetector).toHaveBeenLastCalledWith('accurate');
  });
});
