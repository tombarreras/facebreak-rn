// The live session's share behaviour (005 tasks T052; SC-002, FR-006, FR-009, A-13): the snapshot at a
// tap is paired with the displayed frame, and the share sheet's pause keeps the averaging window.
import type { LiveShareSnapshot, Rect, ShareRequest, ShareSnapshot } from '@facebreak/core';
import { expandedBoundingBox } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { AppStateStatus } from 'react-native';
import { AppState } from 'react-native';

import type { ShareEnvironment } from '../share/share-environment';
import { LiveScreen } from './LiveScreen';
import { emitFrame, FACE, FRAME_H, FRAME_W, liveHarness, settle } from './test-support/live-env';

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

async function layout() {
  await act(async () => {
    await fireEvent(screen.getByTestId('live-preview'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: FRAME_W, height: FRAME_H } } });
    await Promise.resolve();
  });
}

interface Pending {
  resolve(outcome: 'completed' | 'cancelled'): void;
}

function shareEnv(mode: 'immediate' | 'held' = 'immediate') {
  const snapshots: ShareSnapshot[] = [];
  const held: Pending[] = [];
  const compose = jest.fn((snapshot: ShareSnapshot, token: number) => {
    snapshots.push(snapshot);
    return Promise.resolve(`file:///cache/share/${token}.jpg`);
  });
  const share = jest.fn(
    (_request: ShareRequest) =>
      new Promise<'completed' | 'cancelled'>((resolve) => {
        if (mode === 'immediate') resolve('completed');
        else held.push({ resolve });
      }),
  );
  const noteTap = jest.fn();
  const env: ShareEnvironment = {
    composer: { compose },
    target: { share },
    files: { pathFor: (t) => `file:///cache/share/${t}.jpg`, clear: () => undefined, delete: () => undefined, count: () => 0 },
    interactions: { nonClassifierInteraction: () => undefined },
    noteTap,
  };
  return { env, snapshots, held, compose, share, noteTap };
}

/** The face moves one pixel per frame, so each frame's box is distinct. */
const faceAt = (n: number): Rect => ({ left: FACE.left - 10 + (n % 20), top: FACE.top, right: FACE.right - 10 + (n % 20), bottom: FACE.bottom });

describe('useLiveSession share (005 US2)', () => {
  it('in 50 taps, every snapshot is built from the frame displayed at the tap, with its box and lines (SC-002, FR-006)', async () => {
    const s = shareEnv();
    const h = liveHarness({ built: new Set(['share']), share: s.env });
    let n = 0;
    h.detect.mockImplementation(() => Promise.resolve([faceAt(n++)]));
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout();
    for (let tap = 0; tap < 50; tap += 1) {
      await emitFrame(h.latest(), tap * 200);
      const displayedLines = screen.getByTestId('live-result-line-0').props.children as unknown;
      await act(async () => {
        await fireEvent.press(screen.getByTestId('bar-share'));
      });
      await settle();
      const snapshot = s.snapshots[tap] as LiveShareSnapshot | undefined;
      expect(snapshot?.source).toBe('live');
      expect(snapshot?.frame.sequence).toBe(tap);
      expect(s.noteTap).toHaveBeenLastCalledWith(tap);
      expect(snapshot?.box).toEqual(expandedBoundingBox(faceAt(tap), FRAME_W, FRAME_H, 'shoulders'));
      expect(snapshot?.lines[0]).toBe(displayedLines);
    }
    expect(s.share).toHaveBeenCalledTimes(50);
  });

  it('a share pause keeps the averaging window: the restart does not reset the pipeline (US2 AC3, FR-009, A-13)', async () => {
    const s = shareEnv('held');
    const h = liveHarness({ built: new Set(['share']), share: s.env });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout();
    await emitFrame(h.latest(), 0);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('bar-share'));
    });
    await settle();
    expect(s.share).toHaveBeenCalledTimes(1);
    // Android: the chooser pauses the activity.
    const first = h.latest();
    await setAppState('background');
    expect(first.state).toBe('stopped');
    await act(async () => {
      s.held[0]?.resolve('completed');
      await Promise.resolve();
    });
    await setAppState('active');
    expect(h.sources).toHaveLength(2);
    expect(h.latest().state).toBe('running');
    // The result is still there without a new frame: the window and lines were kept.
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 8');
    // Classification continues on the restarted camera.
    await emitFrame(h.latest(), 100);
    expect(screen.getByTestId('live-result')).toBeTruthy();
  });

  it('an ordinary background still resets on restart (002 FR-018)', async () => {
    const s = shareEnv();
    const h = liveHarness({ built: new Set(['share']), share: s.env });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await layout();
    await emitFrame(h.latest(), 0);
    // A completed share before the background does not mark the pause.
    await act(async () => {
      await fireEvent.press(screen.getByTestId('bar-share'));
    });
    await settle();
    await setAppState('background');
    await setAppState('active');
    expect(screen.queryByTestId('live-result')).toBeNull();
  });
});

// 007 FR-021, FR-022 (tasks T040, T066): stored settings changes reach the running session.
describe('useLiveSession with the stored settings (007)', () => {
  function stored() {
    const { SettingsController, MemoryPreferenceStore } = jest.requireActual<typeof import('@facebreak/core')>('@facebreak/core');
    return new SettingsController({}, new MemoryPreferenceStore());
  }

  it('an analysis time change restarts the averaging window with the new length; an equal value does not (US2 AC3, A-10)', async () => {
    const core = jest.requireActual<typeof import('@facebreak/core')>('@facebreak/core');
    const reset = jest.spyOn(core.LivePipeline.prototype, 'reset');
    const settings = stored();
    const h = liveHarness({ settings });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('averaging-window-s')).toHaveTextContent('5');
    reset.mockClear();
    await act(() => {
      settings.set('analysisTime', 10);
    });
    await settle();
    expect(reset).toHaveBeenCalledWith('analysis-time-changed');
    expect(screen.getByTestId('averaging-window-s')).toHaveTextContent('10');
    reset.mockClear();
    await act(() => {
      settings.set('analysisTime', 10);
    });
    await settle();
    expect(reset).not.toHaveBeenCalled();
  });

  it('a performance mode change applies to the next processed frame without restarting the session (US4 AC1)', async () => {
    const settings = stored();
    const fast = jest.fn((_f: unknown) => Promise.resolve([FACE] as Rect[]));
    const accurate = jest.fn((_f: unknown) => Promise.resolve([FACE] as Rect[]));
    const h = liveHarness({ settings, createDetector: (mode) => (mode === 'accurate' ? accurate : fast) });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    expect(fast).toHaveBeenCalled();
    const sources = h.sources.length;
    await act(() => {
      settings.set('performanceMode', 'accurate');
    });
    await settle();
    expect(screen.getByTestId('detector-mode')).toHaveTextContent('accurate');
    await emitFrame(h.latest(), 400);
    expect(accurate).toHaveBeenCalledTimes(1);
    // The camera session was not restarted.
    expect(h.sources.length).toBe(sources);
  });
});
