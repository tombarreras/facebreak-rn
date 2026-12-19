// The live screen with an injected frame source, detector and model (002 tasks T025, T075, T088).
import { expandedBoundingBox, frameRectToView } from '@facebreak/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { AppStateStatus } from 'react-native';
import { AppState, StyleSheet } from 'react-native';

import { createAppServices } from '../app-services';
import { LiveScreen } from './LiveScreen';
import { ageScores, emitFrame, FACE, FRAME_H, FRAME_W, liveHarness, settle } from './test-support/live-env';

let appStateListener: ((state: AppStateStatus) => void) | undefined;
beforeEach(() => {
  appStateListener = undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListener = listener;
    return { remove: () => undefined };
  });
});
afterEach(() => jest.restoreAllMocks());

async function setAppState(state: AppStateStatus) {
  await act(async () => {
    appStateListener?.(state);
    await Promise.resolve();
  });
  await settle();
}

async function layout(width: number, height: number) {
  await act(async () => {
    await fireEvent(screen.getByTestId('live-preview'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } } });
    await Promise.resolve();
  });
}

function boxPosition() {
  const style = StyleSheet.flatten(screen.getByTestId('face-box').props.style as object) as { left: number; top: number; width: number; height: number };
  return { left: style.left, top: style.top, width: style.width, height: style.height };
}

function expectedBox(face = FACE, view = { width: FRAME_W, height: FRAME_H }, mirrored = true) {
  const crop = expandedBoundingBox(face, FRAME_W, FRAME_H, 'shoulders');
  const r = frameRectToView(crop, { width: FRAME_W, height: FRAME_H }, view, { fit: 'cover', mirrored });
  if (!r) throw new Error('box not visible');
  return { left: r.left, top: r.top, width: r.right - r.left, height: r.bottom - r.top };
}

describe('LiveScreen with shared AppServices (004 research §8, tasks T018)', () => {
  it('uses the shared selection, models and detector and behaves as before', async () => {
    const h = liveHarness();
    const services = createAppServices({
      catalogue: h.env.catalogue,
      entitlements: h.env.entitlements,
      loadModel: (name) => h.env.loadModel(name),
      createDetector: (mode) => h.env.createDetector(mode),
      ...(h.env.openPremium ? { openPremium: h.env.openPremium } : {}),
    });
    await render(<LiveScreen env={{ ...h.env, services }} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 8');
    expect(services.models.has('AgeModel5')).toBe(true);
    expect(h.loadModel).toHaveBeenCalledTimes(1);
    // A selection made elsewhere (the still screen) applies here too (FR-018).
    await act(async () => {
      services.choose('gender');
      await Promise.resolve();
    });
    await settle();
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toContain('Gender');
  });
});

describe('LiveScreen: live result (US1)', () => {
  it('draws the box and shows "Apparent age" for a face (US1 AC1)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('face-box')).toBeTruthy();
    expect(screen.getByTestId('live-result')).toBeTruthy();
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 8');
    expect(screen.getByTestId('live-result').props.accessibilityLabel).toBe('Age. Apparent age: 8');
    expect(boxPosition()).toEqual(expectedBox());
    expect(h.loadModel).toHaveBeenCalledTimes(1);
    expect(h.loadModel).toHaveBeenCalledWith('AgeModel5');
  });

  it('draws one box, around the larger of two faces (US1 AC4)', async () => {
    const h = liveHarness();
    const small = { left: 5, top: 5, right: 20, bottom: 20 };
    h.detect.mockResolvedValue([small, FACE]);
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    expect(screen.getAllByTestId('face-box')).toHaveLength(1);
    expect(boxPosition()).toEqual(expectedBox());
  });

  it('removes the box and the result on a no-face frame and exposes no-face (FR-025)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    h.detect.mockResolvedValueOnce([]);
    await emitFrame(h.latest(), 200);
    expect(screen.queryByTestId('face-box')).toBeNull();
    expect(screen.queryByTestId('live-result')).toBeNull();
    expect(screen.getByTestId('no-face').props.accessibilityLabel).toBe('No face detected');
  });

  it('stops the source in the background and restarts it with an empty window when active (FR-036, FR-018)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('live-result')).toBeTruthy();
    const first = h.latest();
    await setAppState('background');
    expect(first.state).toBe('stopped');
    expect(screen.queryByTestId('live-result')).toBeNull();
    await setAppState('active');
    expect(h.sources).toHaveLength(2);
    expect(h.latest().state).toBe('running');
    expect(screen.queryByTestId('live-result')).toBeNull();
    h.run.mockResolvedValue(ageScores('40'));
    await emitFrame(h.latest(), 50);
    // Only the new sample counts: the window was emptied on restart.
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 40');
  });

  it('ignores "inactive" (iOS shows the permission prompt that way)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await setAppState('inactive');
    expect(h.latest().state).toBe('running');
  });

  it('stops on blur and restarts on focus (FR-036)', async () => {
    const h = liveHarness();
    const view = await render(<LiveScreen env={h.env} focused />);
    await settle();
    const first = h.latest();
    await view.rerender(<LiveScreen env={h.env} focused={false} />);
    await settle();
    expect(first.state).toBe('stopped');
    await view.rerender(<LiveScreen env={h.env} focused />);
    await settle();
    expect(h.sources).toHaveLength(2);
    expect(h.latest().state).toBe('running');
  });

  it('shows camera-unavailable on a source error, and camera-retry restarts the camera', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await act(async () => {
      h.latest().fail({ code: 'camera-unavailable', message: 'in use' });
      await Promise.resolve();
    });
    expect(screen.getByTestId('camera-unavailable')).toHaveTextContent('Camera unavailable');
    await act(async () => {
      await fireEvent.press(screen.getByTestId('camera-retry'));
      await Promise.resolve();
    });
    await settle();
    expect(screen.queryByTestId('camera-unavailable')).toBeNull();
    expect(h.sources).toHaveLength(2);
    expect(h.latest().state).toBe('running');
  });

  it('shows analysis-unavailable after failures over a whole window, and analysis-retry restarts (A-3, A-23)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    h.run.mockRejectedValue(new Error('tflite'));
    for (const t of [200, 2000, 5300]) await emitFrame(h.latest(), t);
    expect(screen.getByTestId('analysis-unavailable')).toHaveTextContent('Analysis unavailable');
    // The message replaces the result; the box keeps tracking the face.
    expect(screen.queryByTestId('live-result')).toBeNull();
    expect(screen.getByTestId('face-box')).toBeTruthy();
    expect(h.latest().state).toBe('running');
    h.run.mockResolvedValue(ageScores('8'));
    await act(async () => {
      await fireEvent.press(screen.getByTestId('analysis-retry'));
      await Promise.resolve();
    });
    await settle();
    expect(screen.queryByTestId('analysis-unavailable')).toBeNull();
    expect(h.sources).toHaveLength(2);
    await emitFrame(h.latest(), 6000);
    expect(screen.getByTestId('live-result')).toBeTruthy();
  });

  it('replaces the result with analysis-unavailable and brings it back on the next successful classification (Edge Cases "Inference fails")', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('live-result')).toBeTruthy();
    h.run.mockRejectedValue(new Error('tflite'));
    for (const t of [200, 2000, 5300]) await emitFrame(h.latest(), t);
    expect(screen.getByTestId('analysis-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('live-result')).toBeNull();
    h.run.mockResolvedValue(ageScores('8'));
    await emitFrame(h.latest(), 5500);
    expect(screen.queryByTestId('analysis-unavailable')).toBeNull();
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 8');
  });

  it('shows analysis-unavailable at once when the model cannot be loaded, and retry loads it again (A-24)', async () => {
    const h = liveHarness();
    h.loadModel.mockRejectedValueOnce(new Error('missing model'));
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('analysis-unavailable')).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('analysis-retry'));
      await Promise.resolve();
    });
    await settle();
    expect(h.loadModel).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('analysis-unavailable')).toBeNull();
  });

  // SC-009 in Jest: no JavaScript network transport is touched (fetch, XMLHttpRequest, WebSocket,
  // EventSource). Native modules cannot be observed here; the live-offline Maestro flow runs a
  // session with the device in airplane mode (Android) for that.
  it('never uses the network during a session: no fetch, XMLHttpRequest, WebSocket or EventSource (SC-009)', async () => {
    const g = globalThis as Record<string, unknown>;
    const transports = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'] as const;
    const saved = Object.fromEntries(transports.map((name) => [name, g[name]]));
    const spies = Object.fromEntries(
      transports.map((name) => [
        name,
        jest.fn(() => {
          throw new Error(`network access through ${name}`);
        }),
      ]),
    );
    for (const name of transports) g[name] = spies[name];
    try {
      const h = liveHarness();
      await render(<LiveScreen env={h.env} />);
      await settle();
      for (const t of [0, 200, 400]) await emitFrame(h.latest(), t);
      expect(screen.getByTestId('live-result-line-0')).toBeTruthy();
      for (const name of transports) expect(spies[name]).not.toHaveBeenCalled();
    } finally {
      for (const name of transports) g[name] = saved[name];
    }
  });

  it('keeps main-screen as the root and renders no Gallery, Take Picture, Share or top-bar entry (A-14, A-20)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('main-screen')).toBeTruthy();
    expect(screen.getByTestId('bottom-bar')).toBeTruthy();
    expect(screen.getByTestId('classifier-picker')).toBeTruthy();
    for (const id of ['bar-gallery', 'bar-take-picture', 'bar-share', 'top-premium', 'top-settings']) expect(screen.queryByTestId(id)).toBeNull();
  });
});

describe('LiveScreen: lens and cameras (US4)', () => {
  it('starts on the front lens, mirrored preview and box, unmirrored text (FR-007, FR-008)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    expect(h.latest().lens).toBe('front');
    expect(screen.getByTestId('active-lens')).toHaveTextContent('front');
    expect(screen.getByTestId('test-preview').props.accessibilityHint).toBe('mirrored');
    expect(boxPosition()).toEqual(expectedBox(FACE, { width: FRAME_W, height: FRAME_H }, true));
    const lineStyle = StyleSheet.flatten(screen.getByTestId('live-result-line-0').props.style as object) as { transform?: unknown };
    expect(lineStyle.transform).toBeUndefined();
  });

  it('switch-lens stops the source, switches, restarts, clears the result and resets (US4 AC2)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    const front = h.latest();
    const button = screen.getByTestId('switch-lens');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('Switch camera');
    expect(button.props.accessibilityValue).toEqual({ text: 'Front camera' });
    await act(async () => {
      await fireEvent.press(button);
      await Promise.resolve();
    });
    await settle();
    expect(front.state).toBe('stopped');
    expect(h.latest().lens).toBe('back');
    expect(screen.getByTestId('active-lens')).toHaveTextContent('back');
    expect(screen.getByTestId('switch-lens').props.accessibilityValue).toEqual({ text: 'Back camera' });
    expect(screen.queryByTestId('live-result')).toBeNull();
    expect(screen.getByTestId('test-preview').props.accessibilityHint).toBe('not-mirrored');
    h.run.mockResolvedValue(ageScores('30'));
    await emitFrame(h.latest(), 10);
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 30');
    expect(boxPosition()).toEqual(expectedBox(FACE, { width: FRAME_W, height: FRAME_H }, false));
  });

  it('has no lens switch with one camera', async () => {
    const h = liveHarness({ cameras: { front: false, back: true } });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.queryByTestId('switch-lens')).toBeNull();
    expect(h.latest().lens).toBe('back');
  });

  it('shows no-camera and never asks for the permission without a camera (FR-011, US4 AC4)', async () => {
    const h = liveHarness({ cameras: { front: false, back: false }, permission: { status: 'not-determined' } });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('no-camera')).toHaveTextContent('No camera detected');
    expect(screen.queryByTestId('permission-explanation')).toBeNull();
    expect(h.permission.requests).toBe(0);
    expect(h.sources).toHaveLength(0);
  });
});

describe('LiveScreen: rotation (US6)', () => {
  it('re-maps the box on a layout change without stopping the source or resetting anything (FR-035)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(80, 160);
    await emitFrame(h.latest(), 0);
    expect(boxPosition()).toEqual(expectedBox(FACE, { width: 80, height: 160 }));
    await act(async () => {
      await fireEvent.press(screen.getByTestId('switch-lens'));
      await Promise.resolve();
    });
    await settle();
    await emitFrame(h.latest(), 10);
    const source = h.latest();
    await layout(400, 200);
    expect(boxPosition()).toEqual(expectedBox(FACE, { width: 400, height: 200 }, false));
    expect(source.state).toBe('running');
    expect(h.sources).toHaveLength(2);
    expect(screen.getByTestId('active-lens')).toHaveTextContent('back');
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 8');
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Age');
    // The result area (live-result and, under it, the 003 framing) keeps its bottom-start placement.
    expect(StyleSheet.flatten(screen.getByTestId('live-result-area').props.style as object)).toMatchObject({ position: 'absolute', bottom: 12, start: 12 });
    expect(within(screen.getByTestId('live-result-area')).getByTestId('live-result')).toBeTruthy();
  });
});

describe('LiveScreen: still screen entry points (004 US1, US2; tasks T048)', () => {
  it('with gallery and take-picture built, the bar opens the still screen with library or camera', async () => {
    const h = liveHarness({ built: new Set(['gallery', 'take-picture']) });
    const onOpenStill = jest.fn();
    await render(<LiveScreen env={h.env} onOpenStill={onOpenStill} />);
    await settle();
    await act(async () => fireEvent.press(screen.getByTestId('bar-gallery')));
    expect(onOpenStill).toHaveBeenLastCalledWith('library');
    await act(async () => fireEvent.press(screen.getByTestId('bar-take-picture')));
    expect(onOpenStill).toHaveBeenLastCalledWith('camera');
    expect(screen.getByTestId('bar-gallery').props.accessibilityLabel).toBe('Choose a photo');
    expect(screen.getByTestId('bar-take-picture').props.accessibilityLabel).toBe('Take a picture');
    expect(screen.queryByTestId('bar-live')).toBeNull();
  });

  it('Gallery stays reachable from the denied permission screen', async () => {
    const h = liveHarness({ built: new Set(['gallery', 'take-picture']), permission: { status: 'denied' } });
    const onOpenStill = jest.fn();
    await render(<LiveScreen env={h.env} onOpenStill={onOpenStill} />);
    await settle();
    expect(screen.getByTestId('permission-blocked')).toBeTruthy();
    expect(screen.queryByTestId('bar-take-picture')).toBeNull();
    await act(async () => fireEvent.press(screen.getByTestId('bar-gallery')));
    expect(onOpenStill).toHaveBeenCalledWith('library');
  });
});
