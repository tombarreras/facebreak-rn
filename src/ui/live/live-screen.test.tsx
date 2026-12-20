// The live screen with an injected frame source, detector and model (002 tasks T025, T075, T088).
import type { BuiltFeature, ShareRequest, ShareSnapshot } from '@facebreak/core';
import { CATALOGUE, expandedBoundingBox, frameRectToView, localizationFor, messagesFor, premiumEntitlements } from '@facebreak/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { AppStateStatus } from 'react-native';
import { AppState, PixelRatio, StyleSheet, View } from 'react-native';

import type { ShareComposer } from '../../adapters/share/share-composer';
import type { ShareFiles } from '../../adapters/share/share-files';
import { createShareTestSetup } from '../../testing/recording-share-target';
import { createAppServices, InteractionCounter } from '../app-services';
import { createShareServices } from '../share/share-services';
import type { ShareEnvironment } from '../share/share-environment';
import { lostPremium } from '../premium/test-support/premium-fixture';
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

// 008 US1, FR-033: the result line, its accessibility text and the bar labels in Japanese.
describe('LiveScreen in Japanese (008 T040)', () => {
  it('shows the ja age line, accessibility text and gallery label', async () => {
    const ja = messagesFor('ja');
    const h = liveHarness({ messages: ja, locale: 'ja' });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent(ja('result.age.single', { age: 8 }));
    expect(ja('result.age.single', { age: 8 })).toBe('見た目の年齢： 8');
    expect(screen.getByTestId('live-result').props.accessibilityLabel).toBe(ja('a11y.result', { classifier: ja('classifier.age'), lines: ja('result.age.single', { age: 8 }) }));
  });
});

// 008 FR-019, US2 AC4: the preview and face box sit in a left-to-right layer whatever the language.
describe('LiveScreen in Arabic (008 T056)', () => {
  it('keeps the preview and face box in a direction: ltr layer and keeps the box position', async () => {
    const ar = localizationFor('ar');
    const h = liveHarness({ messages: ar.messages, locale: 'ar', direction: 'rtl' });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    expect(StyleSheet.flatten(screen.getByTestId('live-image-layer').props.style)).toMatchObject({ direction: 'ltr' });
    expect(within(screen.getByTestId('live-image-layer')).getByTestId('face-box')).toBeTruthy();
    expect(boxPosition()).toEqual(expectedBox());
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

// 005 contracts/share-ui.md § Bottom bar, § Live screen (tasks T044, T053, T060; FR-001 to FR-008).
describe('LiveScreen: share (005 US2, US3)', () => {
  function shareEnv() {
    const compose = jest.fn((_snapshot: ShareSnapshot, token: number) => Promise.resolve(`file:///cache/share/${token}.jpg`));
    const share = jest.fn((_request: ShareRequest) => Promise.resolve('completed' as const));
    const env: ShareEnvironment = {
      composer: { compose },
      target: { share },
      files: { pathFor: (t) => `file:///cache/share/${t}.jpg`, clear: () => undefined, delete: () => undefined, count: () => 0 },
      interactions: { nonClassifierInteraction: () => undefined },
    };
    return { env, compose, share };
  }
  const built = new Set<BuiltFeature>(['gallery', 'take-picture', 'share']);

  it('shows bar-share last while the camera runs, disabled until a result is shown (T044, FR-003)', async () => {
    const s = shareEnv();
    const h = liveHarness({ built, share: s.env });
    await render(<LiveScreen env={h.env} />);
    await settle();
    const ids = screen.getAllByTestId(/^(bar-gallery|bar-take-picture|classifier-picker|switch-lens|bar-share)$/).map((n) => n.props.testID as string);
    expect(ids.at(-1)).toBe('bar-share');
    expect(screen.getByTestId('bar-share').props.accessibilityLabel).toBe('Share');
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('with a result, a tap passes the displayed frame, preview size, pixel ratio, mirroring and lines; classification continues (T053)', async () => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(2.5);
    const s = shareEnv();
    const h = liveHarness({ built, share: s.env });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W * 2, FRAME_H * 2);
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
    await act(async () => {
      await fireEvent.press(screen.getByTestId('bar-share'));
    });
    await settle();
    expect(s.compose).toHaveBeenCalledTimes(1);
    expect(s.compose.mock.calls[0]?.[0]).toMatchObject({
      source: 'live',
      viewSize: { width: FRAME_W * 2, height: FRAME_H * 2 },
      pixelRatio: 2.5,
      mirrored: true,
      classifierId: 'age',
      lines: ['Apparent age: 8'],
      direction: 'ltr',
      frame: { sequence: 0 },
    });
    expect(s.share).toHaveBeenCalledTimes(1);
    h.run.mockResolvedValue(ageScores('40'));
    await emitFrame(h.latest(), 2000);
    expect(screen.getByTestId('live-result')).toBeTruthy();
    expect(h.run.mock.calls.length).toBeGreaterThan(1);
  });

  it('the back lens is not mirrored (FR-008)', async () => {
    const s = shareEnv();
    const h = liveHarness({ built, share: s.env });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('switch-lens'));
    });
    await settle();
    await emitFrame(h.latest(), 0);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('bar-share'));
    });
    await settle();
    expect(s.compose.mock.calls[0]?.[0]).toMatchObject({ source: 'live', mirrored: false });
  });

  it('permission denied or no camera: no bar-share (FR-002, US3 AC1)', async () => {
    const denied = liveHarness({ built, share: shareEnv().env, permission: { status: 'denied' } });
    const view = await render(<LiveScreen env={denied.env} />);
    await settle();
    expect(screen.queryByTestId('bar-share')).toBeNull();
    await view.unmount();
    const none = liveHarness({ built, share: shareEnv().env, cameras: { front: false, back: false } });
    await render(<LiveScreen env={none.env} />);
    await settle();
    expect(screen.queryByTestId('bar-share')).toBeNull();
  });

  it('no face: bar-share present but disabled and inert; a face enables it with no other action (US3 AC2, AC3)', async () => {
    const s = shareEnv();
    const h = liveHarness({ built, share: s.env });
    h.detect.mockResolvedValue([]);
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('no-face')).toBeTruthy();
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => {
      await fireEvent.press(screen.getByTestId('bar-share'));
    });
    await settle();
    expect(s.compose).not.toHaveBeenCalled();
    expect(s.share).not.toHaveBeenCalled();
    h.detect.mockResolvedValue([FACE]);
    await emitFrame(h.latest(), 500);
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: false });
  });
});

// 005 US4 on the live screen with the recording target (tasks T066; FR-023, FR-026).
describe('LiveScreen: share failures (005 US4)', () => {
  function memoryFiles(): ShareFiles & { readonly stored: Set<string> } {
    const stored = new Set<string>();
    return {
      stored,
      pathFor: (t) => `file:///cache/share/${t}.jpg`,
      clear: () => stored.clear(),
      delete: (uri) => {
        stored.delete(uri);
        stored.delete(`${uri}.part`);
      },
      count: () => stored.size,
    };
  }

  it('fail then complete: the banner once on the same screen, classification continues, at most one file', async () => {
    const files = memoryFiles();
    const composer: ShareComposer = {
      compose: (_snapshot, token) => {
        files.stored.add(files.pathFor(token));
        return Promise.resolve(files.pathFor(token));
      },
    };
    const services = createShareServices(createShareTestSetup(['fail', 'complete'], { share: () => Promise.resolve('completed') }), new InteractionCounter(), composer, files);
    const h = liveHarness({ built: new Set<BuiltFeature>(['share']), share: services.environment });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('bar-share'));
    });
    await settle();
    expect(screen.getByTestId('share-failed')).toHaveTextContent('Failed to share image');
    expect(screen.getByTestId('live-result')).toBeTruthy();
    expect(files.count()).toBe(0);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('bar-share'));
    });
    await settle();
    expect(services.recorder?.getSnapshot()).toMatchObject({ count: 2, outcome: 'completed', frameMatch: 'yes' });
    expect(files.count()).toBe(1);
  });
});

// 006 contracts/premium-ui.md § Status indicator, § Wiring (tasks T048; FR-020, FR-035, SC-002).
describe('LiveScreen: premium indicator (006 US1)', () => {
  const source = (status: 'free' | 'pending' | 'premium') => ({ get: () => status, subscribe: () => () => undefined });

  it('with premium-status built, the indicator sits in the top start corner in portrait and landscape', async () => {
    const h = liveHarness({ built: new Set<BuiltFeature>(['premium-status']), premiumStatus: source('free') });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(200, 400);
    expect(screen.getByTestId('premium-indicator-free')).toBeTruthy();
    const corner = { position: 'absolute', top: 8, start: 8 };
    expect(StyleSheet.flatten(screen.getByTestId('top-bar').props.style as object)).toMatchObject(corner);
    await layout(400, 200);
    expect(StyleSheet.flatten(screen.getByTestId('top-bar').props.style as object)).toMatchObject(corner);
    expect(within(screen.getByTestId('top-bar')).getByTestId('premium-indicator')).toBeTruthy();
  });

  it('a cached premium status shows premium on the first render (SC-002)', async () => {
    const h = liveHarness({ built: new Set<BuiltFeature>(['premium-status']), premiumStatus: source('premium') });
    await render(<LiveScreen env={h.env} />);
    expect(screen.getByTestId('premium-indicator-premium')).toBeTruthy();
  });

  it('a tap opens Premium with no requested classifier (FR-020)', async () => {
    const h = liveHarness({ built: new Set<BuiltFeature>(['premium-status']), premiumStatus: source('free') });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await act(async () => fireEvent.press(screen.getByTestId('premium-indicator')));
    expect(h.openPremium).toHaveBeenCalledTimes(1);
    expect(h.openPremium).toHaveBeenCalledWith();
  });

  it('no indicator when premium-status is not built or there is no status source', async () => {
    const h = liveHarness({ premiumStatus: source('free') });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.queryByTestId('premium-indicator')).toBeNull();
  });

  it('renders the test controls (the fake store controls in test builds) in a tappable container', async () => {
    const h = liveHarness({ renderTestControls: () => <View testID="test-controls-probe" /> });
    await render(<LiveScreen env={h.env} />);
    await settle();
    const probe = screen.getByTestId('test-controls-probe');
    expect(probe.parent?.parent?.props.pointerEvents ?? probe.parent?.props.pointerEvents).toBe('box-none');
  });
});

// 006 A-17 (tasks T070): the premium notice shows on the live screen.
describe('LiveScreen: premium notice (006 US5, US7)', () => {
  it('shows a queued lost notice while focused, once', async () => {
    const premium = await lostPremium();
    const h = liveHarness();
    const services = createAppServices({
      catalogue: CATALOGUE,
      entitlements: premiumEntitlements(premium, CATALOGUE),
      premium,
      loadModel: h.loadModel,
      createDetector: () => h.detect,
    });
    await render(<LiveScreen env={{ ...h.env, services }} />);
    await settle();
    expect(screen.getByTestId('premium-notice-lost')).toBeTruthy();
    expect(services.consumeNotice()).toBeNull();
  });

  it('takes nothing while another screen covers it', async () => {
    const premium = await lostPremium();
    const h = liveHarness();
    const services = createAppServices({ catalogue: CATALOGUE, entitlements: premiumEntitlements(premium, CATALOGUE), premium, loadModel: h.loadModel, createDetector: () => h.detect });
    await render(<LiveScreen env={{ ...h.env, services }} focused={false} />);
    await settle();
    expect(screen.queryByTestId('premium-notice')).toBeNull();
  });
});

// 007 contracts/settings-ui.md § Entry points (tasks T028; FR-001, A-26).
describe('LiveScreen: Settings gear (007 US1)', () => {
  it('with settings built, the gear sits in the top end corner and opens Settings', async () => {
    const h = liveHarness({ built: new Set<BuiltFeature>(['settings']) });
    const onOpenSettings = jest.fn();
    await render(<LiveScreen env={h.env} onOpenSettings={onOpenSettings} />);
    await settle();
    expect(StyleSheet.flatten(screen.getByTestId('top-bar-end').props.style as object)).toMatchObject({ position: 'absolute', top: 8, end: 8 });
    const gear = within(screen.getByTestId('top-bar-end')).getByTestId('settings-button');
    expect(gear.props.accessibilityLabel).toBe('Settings');
    await act(async () => fireEvent.press(gear));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('no gear when settings is not built or there is no handler', async () => {
    const h = liveHarness({ built: new Set<BuiltFeature>(['settings']) });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.queryByTestId('settings-button')).toBeNull();
    const plain = liveHarness();
    await render(<LiveScreen env={plain.env} onOpenSettings={jest.fn()} />);
    await settle();
    expect(screen.queryByTestId('settings-button')).toBeNull();
  });

  it('a stored setting change applies to the overlay when the screen returns to focus (US1 AC3)', async () => {
    const { SettingsController, MemoryPreferenceStore } = jest.requireActual<typeof import('@facebreak/core')>('@facebreak/core');
    const store = new MemoryPreferenceStore();
    const settings = new SettingsController({}, store);
    const h = liveHarness({ settings });
    const view = await render(<LiveScreen env={h.env} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 0);
    expect(StyleSheet.flatten(screen.getByTestId('face-box-line').props.style as object)).toMatchObject({ borderColor: '#00FF00', borderWidth: 5 });
    await act(() => {
      settings.set('boxColor', 'red');
      settings.set('boxLineWidth', 10);
    });
    await view.rerender(<LiveScreen env={h.env} focused={false} />);
    await settle();
    await view.rerender(<LiveScreen env={h.env} focused />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    await emitFrame(h.latest(), 200);
    expect(StyleSheet.flatten(screen.getByTestId('face-box-line').props.style as object)).toMatchObject({ borderColor: '#FF0000', borderWidth: 10 });
  });
});

// 007 contracts/review.md § Wiring (T100; FR-071, A-11): every control reports its interaction.
describe('LiveScreen: review interactions (007 US7)', () => {
  const status = { get: () => 'free' as const, subscribe: () => () => undefined };

  async function renderWithSpy() {
    const h = liveHarness({ built: new Set<BuiltFeature>(['gallery', 'take-picture', 'premium-status', 'settings']), premiumStatus: status });
    const services = createAppServices({
      catalogue: h.env.catalogue,
      entitlements: h.env.entitlements,
      loadModel: (name) => h.env.loadModel(name),
      createDetector: (mode) => h.env.createDetector(mode),
      ...(h.env.openPremium ? { openPremium: h.env.openPremium } : {}),
    });
    const interaction = jest.spyOn(services.review, 'interaction');
    const chosen = jest.spyOn(services.review, 'classifierChosen');
    await render(<LiveScreen env={{ ...h.env, services }} onOpenStill={jest.fn()} onOpenSettings={jest.fn()} />);
    await settle();
    await layout(FRAME_W, FRAME_H);
    return { interaction, chosen };
  }

  it('Gallery, Take Picture, lens switch, Premium indicator and the Settings gear each report their kind', async () => {
    const { interaction } = await renderWithSpy();
    const taps: [string, string][] = [
      ['bar-gallery', 'gallery'],
      ['bar-take-picture', 'takePicture'],
      ['switch-lens', 'lensSwitch'],
      ['premium-indicator', 'premium'],
      ['settings-button', 'settings'],
    ];
    for (const [testID, kind] of taps) {
      interaction.mockClear();
      await act(async () => fireEvent.press(screen.getByTestId(testID)));
      expect({ testID, calls: interaction.mock.calls }).toEqual({ testID, calls: [[kind]] });
    }
  });

  it('opening and dismissing the classifier picker reports nothing (A-11); a different classifier is a change', async () => {
    const { interaction, chosen } = await renderWithSpy();
    await act(async () => fireEvent.press(screen.getByTestId('classifier-picker')));
    await act(async () => fireEvent.press(screen.getByTestId('classifier-picker-backdrop', { includeHiddenElements: true })));
    expect(interaction).not.toHaveBeenCalled();
    expect(chosen).not.toHaveBeenCalled();
    await act(async () => fireEvent.press(screen.getByTestId('classifier-picker')));
    await act(async () => fireEvent.press(screen.getByTestId('classifier-option-gender')));
    expect(chosen).toHaveBeenCalledWith({ changed: true, openPremium: false });
  });

  it('AppState changes and rotation report nothing (FR-071)', async () => {
    const { interaction, chosen } = await renderWithSpy();
    await setAppState('background');
    await setAppState('active');
    await layout(FRAME_H, FRAME_W);
    expect(interaction).not.toHaveBeenCalled();
    expect(chosen).not.toHaveBeenCalled();
  });
});
