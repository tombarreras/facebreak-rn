// 001's main-screen contract (contracts/test-build-launch.md) on the live screen that replaced the
// placeholder (002 research A-20): main-screen is the root, frame-source-id and frame-count are in
// the test-only diagnostics strip, and fixture errors still show frame-source-error.
import { render, screen } from '@testing-library/react-native';

import { LiveScreen } from './live/LiveScreen';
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
