import type { Frame, FrameSource, FrameSourceError, FrameSourceState } from '@facebreak/core';
import { FrameSourceFailure } from '@facebreak/core';
import { act, render, screen } from '@testing-library/react-native';

import { MainScreen } from './MainScreen';

/** A frame source driven by the test. */
class TestSource implements FrameSource {
  state: FrameSourceState = 'idle';
  private frameListeners = new Set<(f: Frame) => void>();
  private errorListeners = new Set<(e: FrameSourceError) => void>();
  private sequence = 0;
  constructor(
    readonly id: string,
    private readonly startError?: FrameSourceError,
  ) {}
  start() {
    if (this.startError) {
      this.state = 'failed';
      for (const l of this.errorListeners) l(this.startError);
      return Promise.reject(new FrameSourceFailure(this.startError));
    }
    this.state = 'running';
    return Promise.resolve();
  }
  stop() {
    this.state = 'stopped';
    return Promise.resolve();
  }
  subscribe(listener: (f: Frame) => void) {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }
  onError(listener: (e: FrameSourceError) => void) {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }
  emit() {
    const frame: Frame = { width: 1, height: 1, data: new Uint8Array(4), sequence: this.sequence++, timestampMs: 0, sourceId: this.id };
    for (const l of this.frameListeners) l(frame);
  }
}

describe('MainScreen', () => {
  it('renders main-screen with the fixture ID', async () => {
    await render(<MainScreen source={new TestSource('synthetic/gradient')} />);
    expect(await screen.findByTestId('main-screen')).toBeTruthy();
    expect(screen.getByTestId('frame-source-id')).toHaveTextContent('synthetic/gradient');
    expect(screen.getByTestId('frame-count')).toHaveTextContent('0');
  });

  it('counts frames as they arrive', async () => {
    const source = new TestSource('synthetic/sequence-3');
    await render(<MainScreen source={source} />);
    await screen.findByTestId('main-screen');
    await act(async () => {
      source.emit();
      source.emit();
      source.emit();
      await Promise.resolve();
    });
    expect(screen.getByTestId('frame-count')).toHaveTextContent('3');
  });

  it('shows frame-source-error with the code and the fixture ID instead of a blank screen', async () => {
    const error: FrameSourceError = {
      code: 'fixture-not-found',
      message: 'Fixture not found: synthetic/does-not-exist.',
      fixtureId: 'synthetic/does-not-exist',
    };
    await render(<MainScreen source={new TestSource('synthetic/does-not-exist', error)} />);
    const node = await screen.findByTestId('frame-source-error');
    expect(node).toHaveTextContent(/fixture-not-found/);
    expect(node).toHaveTextContent(/synthetic\/does-not-exist/);
    expect(screen.queryByTestId('main-screen')).toBeNull();
  });

  it('stops the source when unmounted', async () => {
    const source = new TestSource('camera');
    const view = await render(<MainScreen source={source} />);
    await screen.findByTestId('main-screen');
    await view.unmount();
    expect(source.state).toBe('stopped');
  });
});
