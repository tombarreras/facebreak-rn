// The fake source's preview and its production stub (002 task T027; FR-040, research §8).
import type { Frame, FrameSource, FrameSourceError, FrameSourceState } from '@facebreak/core';
import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import * as stub from '../testing-stub/fake-preview';
import type { FixtureFrameRef } from './fake-frame-source';
import { FAKE_PREVIEW_KIND, FakePreview } from './fake-preview';

class RefSource implements FrameSource {
  readonly id = 'fake';
  state: FrameSourceState = 'running';
  currentFrame: FixtureFrameRef | undefined;
  private listeners = new Set<(f: Frame) => void>();
  start() {
    return Promise.resolve();
  }
  stop() {
    return Promise.resolve();
  }
  subscribe(listener: (f: Frame) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  onError(_listener: (e: FrameSourceError) => void) {
    return () => undefined;
  }
  show(ref: FixtureFrameRef) {
    this.currentFrame = ref;
    const frame: Frame = { width: 1, height: 1, data: new Uint8Array(4), sequence: 0, timestampMs: 0, sourceId: this.id };
    for (const l of this.listeners) l(frame);
  }
}

const ASSETS = { 'adult-1': [101, 102], 'child-1': [201] };

function flat(style: unknown) {
  return StyleSheet.flatten(style as object) as { transform?: unknown };
}

describe('FakePreview', () => {
  it('draws nothing before the first frame', async () => {
    await render(<FakePreview source={new RefSource()} mirrored={false} assets={ASSETS} />);
    expect(screen.queryByTestId('fake-preview')).toBeNull();
  });

  it('draws the fixture frame the source emitted last, with cover fit', async () => {
    const source = new RefSource();
    await render(<FakePreview source={source} mirrored={false} assets={ASSETS} />);
    await act(() => source.show({ fixtureId: 'adult-1', frameIndex: 1 }));
    const image = screen.getByTestId('fake-preview');
    expect(image.props.source).toBe(102);
    expect(image.props.resizeMode).toBe('cover');
    expect(image.props.nativeID).toBe(FAKE_PREVIEW_KIND);
    expect(flat(image.props.style).transform).toBeUndefined();
    await act(() => source.show({ fixtureId: 'child-1', frameIndex: 0 }));
    expect(screen.getByTestId('fake-preview').props.source).toBe(201);
  });

  it('mirrors the image for the front lens', async () => {
    const source = new RefSource();
    source.currentFrame = { fixtureId: 'adult-1', frameIndex: 0 };
    await render(<FakePreview source={source} mirrored assets={ASSETS} />);
    expect(flat(screen.getByTestId('fake-preview').props.style).transform).toEqual([{ scaleX: -1 }]);
  });

  it('carries the release-guard marker', () => {
    expect(FAKE_PREVIEW_KIND).toBe('FACEBREAK_FAKE_PREVIEW');
  });
});

describe('FakePreview production stub', () => {
  it('renders nothing and has no test marker', async () => {
    const source = new RefSource();
    source.currentFrame = { fixtureId: 'adult-1', frameIndex: 0 };
    await render(<stub.FakePreview source={source} mirrored assets={ASSETS} />);
    expect(screen.queryByTestId('fake-preview')).toBeNull();
    expect(stub.FAKE_PREVIEW_KIND).not.toMatch(/^FACEBREAK_/);
  });
});
