// 001's main-screen contract (contracts/test-build-launch.md) on the live screen that replaced the
// placeholder (002 research A-20): main-screen is the root, frame-source-id and frame-count are in
// the test-only diagnostics strip, and fixture errors still show frame-source-error.
import type { BuiltFeature } from '@facebreak/core';
import { localizationFor } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { FrameSourceErrorScreen } from './FrameSourceErrorScreen';
import { LiveScreen } from './live/LiveScreen';
import { LocalizationContext } from './localization/use-localization';
import { openPremium, premiumHref, setPremiumNavigator } from './premium/premium-services';
import { emitFrame, liveHarness, settle } from './live/test-support/live-env';

describe('LiveScreen keeps the 001 main-screen contract', () => {
  it('renders main-screen with the source ID and a frame count of 0', async () => {
    const h = liveHarness({ sourceId: 'synthetic/gradient' });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('main-screen')).toBeTruthy();
    expect(screen.getByTestId('frame-source-id')).toHaveTextContent('test-source');
    expect(screen.getByTestId('frame-count')).toHaveTextContent('0');
  });

  it('counts frames as they arrive', async () => {
    const h = liveHarness();
    h.detect.mockResolvedValue([]);
    await render(<LiveScreen env={h.env} />);
    await settle();
    for (const t of [0, 200, 400]) await emitFrame(h.latest(), t);
    expect(screen.getByTestId('frame-count')).toHaveTextContent('3');
  });

  it('shows frame-source-error with the code and the fixture ID instead of a blank screen', async () => {
    const h = liveHarness({
      startError: { code: 'fixture-not-found', message: 'Fixture not found: synthetic/does-not-exist.', fixtureId: 'synthetic/does-not-exist' },
    });
    await render(<LiveScreen env={h.env} />);
    await settle();
    const node = await screen.findByTestId('frame-source-error');
    expect(node).toHaveTextContent(/fixture-not-found/);
    expect(node).toHaveTextContent(/synthetic\/does-not-exist/);
    expect(screen.queryByTestId('main-screen')).toBeNull();
  });

  it('stops the source when unmounted', async () => {
    const h = liveHarness();
    const view = await render(<LiveScreen env={h.env} />);
    await settle();
    const source = h.latest();
    expect(source.state).toBe('running');
    await view.unmount();
    expect(source.state).toBe('stopped');
  });
});

// 006 contracts/premium-ui.md § Wiring (tasks T055): app/index.tsx sets the navigator, so the
// indicator opens /premium and a locked classifier opens /premium?from=<id>.
describe('LiveScreen opens the Premium screen (006)', () => {
  afterEach(() => setPremiumNavigator(null));

  it('the indicator pushes /premium; a locked classifier pushes /premium?from=<id>', async () => {
    const push = jest.fn();
    setPremiumNavigator((id) => {
      push(premiumHref(id));
    });
    const status = { get: () => 'free' as const, subscribe: () => () => undefined };
    const h = liveHarness({ built: new Set<BuiltFeature>(['premium-status']), premiumStatus: status, openPremium });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await act(async () => fireEvent.press(screen.getByTestId('premium-indicator')));
    expect(push).toHaveBeenLastCalledWith('/premium');
    await act(async () => fireEvent.press(screen.getByTestId('classifier-picker')));
    await act(async () => fireEvent.press(screen.getByTestId('classifier-option-ancestry')));
    expect(push).toHaveBeenLastCalledWith('/premium?from=ancestry');
    expect(premiumHref('character-flaws')).toBe('/premium?from=character-flaws');
  });
});

// 008 FR-024, US4 AC1-2 (tasks T087): the error screen shows the catalogue message of the active
// locale, never the exception text; the detail goes to the local developer log.
describe('FrameSourceErrorScreen (008 FR-024)', () => {
  it('renders the ko error.startup value and no part of the error message', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ko = localizationFor('ko');
    const view = await render(
      <LocalizationContext.Provider value={ko}>
        <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: 'java.io.IOException: boom' }} variant="production" />
      </LocalizationContext.Provider>,
    );
    expect(screen.getByTestId('frame-source-message')).toHaveTextContent(ko.messages('error.startup'));
    expect(screen.queryByTestId('frame-source-error')).toBeNull();
    const json = JSON.stringify(view.toJSON());
    for (const fragment of ['java', 'IOException', 'boom', 'camera-unavailable']) expect(json).not.toContain(fragment);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('java.io.IOException: boom'));
    warn.mockRestore();
  });

  it('test builds add the code and fixture ID, still without the exception text', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await render(<FrameSourceErrorScreen error={{ code: 'fixture-not-found', message: 'java.io.IOException: boom', fixtureId: 'synthetic/x' }} variant="test" />);
    expect(screen.getByTestId('frame-source-error')).toHaveTextContent('fixture-not-found synthetic/x');
    expect(screen.getByTestId('frame-source-error')).not.toHaveTextContent(/boom/);
    jest.restoreAllMocks();
  });
});
