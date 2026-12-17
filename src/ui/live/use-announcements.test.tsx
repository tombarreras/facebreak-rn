// Screen-reader announcements on the live screen (002 tasks T083, T098; FR-030, FR-042; A-5, A-38).
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import { LiveScreen } from './LiveScreen';
import { ageScores, emitFrame, liveHarness, settle } from './test-support/live-env';
import { useAnnouncements } from './use-announcements';

type View = { lines: readonly string[]; noFace: boolean; accessibleText: string };
const result = (text: string): View => ({ lines: [text], noFace: false, accessibleText: `Age. ${text}` });
const NO_FACE: View = { lines: [], noFace: true, accessibleText: 'No face detected' };
const EMPTY: View = { lines: [], noFace: false, accessibleText: '' };

let announce: jest.SpyInstance;
beforeEach(() => {
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
  // jest-expo already mocks AccessibilityInfo: spyOn returns that mock, so clear its calls.
  announce.mockClear();
});
afterEach(() => jest.restoreAllMocks());

async function setup(initial: View, enabled = true) {
  let time = 0;
  const now = () => time;
  const hook = await renderHook((props: { view: View; sessionKey: number; enabled: boolean }) => useAnnouncements(props.view, { sessionKey: props.sessionKey, enabled: props.enabled, now }), {
    initialProps: { view: initial, sessionKey: 0, enabled },
  });
  return {
    ...hook,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe('useAnnouncements', () => {
  it('announces the first result politely (queued)', async () => {
    await setup(result('Apparent age: 30'));
    expect(announce).toHaveBeenCalledWith('Age. Apparent age: 30', { queue: true });
  });

  it('does not announce again within 5 seconds, and never repeats the same text', async () => {
    const h = await setup(result('Apparent age: 30'));
    h.advance(1000);
    await h.rerender({ view: result('Apparent age: 31'), sessionKey: 0, enabled: true });
    expect(announce).toHaveBeenCalledTimes(1);
    h.advance(5000);
    await h.rerender({ view: result('Apparent age: 32'), sessionKey: 0, enabled: true });
    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenLastCalledWith('Age. Apparent age: 32', { queue: true });
  });

  it('announces "No face detected" when a result changes to no face', async () => {
    const h = await setup(result('Apparent age: 30'));
    h.advance(6000);
    await h.rerender({ view: NO_FACE, sessionKey: 0, enabled: true });
    expect(announce).toHaveBeenLastCalledWith('No face detected', { queue: true });
  });

  it('says nothing while disabled or with nothing to say', async () => {
    await setup(result('Apparent age: 30'), false);
    await setup(EMPTY);
    expect(announce).not.toHaveBeenCalled();
  });

  describe('catch-up of changes held back by the 5 s limit (A-38)', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    async function wait(h: Awaited<ReturnType<typeof setup>>, ms: number) {
      h.advance(ms);
      await act(async () => {
        jest.advanceTimersByTime(ms);
        await Promise.resolve();
      });
    }

    it('announces a result that settled 2 s after the previous announcement at 5 s', async () => {
      const h = await setup(result('Apparent age: 30'));
      await wait(h, 2000);
      await h.rerender({ view: result('Apparent age: 31'), sessionKey: 0, enabled: true });
      expect(announce).toHaveBeenCalledTimes(1);
      await wait(h, 2999);
      expect(announce).toHaveBeenCalledTimes(1);
      await wait(h, 1);
      expect(announce).toHaveBeenCalledTimes(2);
      expect(announce).toHaveBeenLastCalledWith('Age. Apparent age: 31', { queue: true });
      await wait(h, 10_000);
      expect(announce).toHaveBeenCalledTimes(2);
    });

    it('announces a face lost 1 s after a result at 5 s, if there is still no face', async () => {
      const h = await setup(result('Apparent age: 30'));
      await wait(h, 1000);
      await h.rerender({ view: NO_FACE, sessionKey: 0, enabled: true });
      await wait(h, 4000);
      expect(announce).toHaveBeenLastCalledWith('No face detected', { queue: true });
      expect(announce).toHaveBeenCalledTimes(2);
    });

    it('announces nothing when the state went back to the announced text', async () => {
      const h = await setup(result('Apparent age: 30'));
      await wait(h, 1000);
      await h.rerender({ view: result('Apparent age: 31'), sessionKey: 0, enabled: true });
      await wait(h, 1000);
      await h.rerender({ view: result('Apparent age: 30'), sessionKey: 0, enabled: true });
      await wait(h, 10_000);
      expect(announce).toHaveBeenCalledTimes(1);
    });

    it('drops the pending text on unmount and on a new session', async () => {
      const h = await setup(result('Apparent age: 30'));
      await wait(h, 1000);
      await h.rerender({ view: result('Apparent age: 31'), sessionKey: 0, enabled: true });
      await h.rerender({ view: EMPTY, sessionKey: 1, enabled: true });
      await wait(h, 10_000);
      expect(announce).toHaveBeenCalledTimes(1);

      const u = await setup(result('Apparent age: 40'));
      await wait(u, 1000);
      await u.rerender({ view: result('Apparent age: 41'), sessionKey: 0, enabled: true });
      await u.unmount();
      await wait(u, 10_000);
      expect(announce).toHaveBeenCalledTimes(2);
      expect(announce).toHaveBeenLastCalledWith('Age. Apparent age: 40', { queue: true });
    });
  });

  it('starts a new session on a new preview start', async () => {
    const h = await setup(result('Apparent age: 30'));
    await h.rerender({ view: EMPTY, sessionKey: 1, enabled: true });
    await h.rerender({ view: result('Apparent age: 30'), sessionKey: 1, enabled: true });
    expect(announce).toHaveBeenCalledTimes(2);
  });
});

describe('LiveScreen accessible text (SC-006, FR-025)', () => {
  it('labels live-result "Age. " + the drawn lines in every state, and announces each new result', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    for (const [age, t] of [
      ['8', 0],
      ['40', 6000],
    ] as const) {
      h.run.mockResolvedValue(ageScores(age));
      await emitFrame(h.latest(), t);
      const lines = screen.getAllByTestId(/^live-result-line-\d+$/).map((line) => String(line.props.children));
      expect(screen.getByTestId('live-result').props.accessibilityLabel).toBe(`Age. ${lines.join(' ')}`);
    }
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Age\. Apparent age: /), { queue: true });
  });

  it('gives no-face the "No face detected" label on a visually empty element', async () => {
    const h = liveHarness();
    h.detect.mockResolvedValue([]);
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    const noFace = screen.getByTestId('no-face');
    expect(noFace.props.accessibilityLabel).toBe('No face detected');
    expect(noFace.props.children).toBeUndefined();
    expect(StyleSheet.flatten(noFace.props.style as object)).toMatchObject({ width: 1, height: 1 });
  });
});
