import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { Frame, FrameSourceError } from '@facebreak/core';
import { decodePngToRgba, sha256Hex } from '@facebreak/core';

import { FakeFrameSource, fixtureIdList } from './fake-frame-source';

const repoRoot = resolve(__dirname, '..', '..');
const synthetic = join(repoRoot, 'fixtures', 'synthetic');

// Asset loading is mocked to read the committed PNG bytes: the generated map gives file paths,
// expo-asset "downloads" them to the same path, and expo-file-system reads them from disk.
jest.mock('./fixtures.generated', () => {
  const path = jest.requireActual<typeof import('node:path')>('node:path');
  const dir = path.join(path.resolve(__dirname, '..', '..'), 'fixtures', 'synthetic');
  return {
    FIXTURE_ASSETS: {
      'synthetic/gradient': [path.join(dir, 'gradient.png')],
      'synthetic/sequence-3': [1, 2, 3].map((n) => path.join(dir, 'sequence-3', `frame-${n}.png`)),
    },
  };
});
jest.mock('expo-asset', () => ({
  Asset: {
    fromModule: (moduleId: string) => ({ localUri: moduleId, uri: moduleId, downloadAsync: () => Promise.resolve() }),
  },
}));
jest.mock('expo-file-system', () => {
  const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
  return {
    File: class {
      readonly filePath: string;
      constructor(filePath: string) {
        this.filePath = filePath;
      }
      bytes() {
        return Promise.resolve(new Uint8Array(fs.readFileSync(this.filePath)));
      }
    },
  };
});

function pixelHash(...parts: string[]) {
  return sha256Hex(decodePngToRgba(readFileSync(join(synthetic, ...parts))).data);
}

describe('FakeFrameSource', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  async function collect(source: FakeFrameSource, advanceMs: number) {
    const frames: Frame[] = [];
    source.subscribe((f) => frames.push(f));
    await source.start();
    await jest.advanceTimersByTimeAsync(advanceMs);
    return frames;
  }

  it('emits frames in fixture order with sequence 0, 1, 2 and the fixture ID as sourceId', async () => {
    const source = new FakeFrameSource({ fixtureId: 'synthetic/sequence-3', fps: 10, loop: false });
    const frames = await collect(source, 1000);
    expect(frames.map((f) => f.sequence)).toEqual([0, 1, 2]);
    expect(frames.every((f) => f.sourceId === 'synthetic/sequence-3')).toBe(true);
    expect(frames.map((f) => sha256Hex(f.data))).toEqual([1, 2, 3].map((n) => pixelHash('sequence-3', `frame-${n}.png`)));
  });

  it("gives each frame exactly the decoded fixture's pixels", async () => {
    const source = new FakeFrameSource({ fixtureId: 'synthetic/gradient', fps: 5 });
    const frames = await collect(source, 0);
    expect(frames).toHaveLength(1);
    expect(frames[0]?.width).toBe(64);
    expect(sha256Hex(frames[0]?.data ?? new Uint8Array())).toBe(pixelHash('gradient.png'));
    expect(source.state).toBe('running');
    await source.stop();
  });

  it('wraps around when loop is true', async () => {
    const source = new FakeFrameSource({ fixtureId: 'synthetic/sequence-3', fps: 10, loop: true });
    const frames = await collect(source, 450);
    expect(frames.length).toBeGreaterThanOrEqual(5);
    const hashes = frames.map((f) => sha256Hex(f.data));
    expect(hashes[3]).toBe(hashes[0]);
    expect(hashes[4]).toBe(hashes[1]);
    expect(frames.map((f) => f.sequence)).toEqual(frames.map((_, i) => i));
    await source.stop();
    expect(source.state).toBe('stopped');
  });

  it('stops after the last frame when loop is false', async () => {
    const source = new FakeFrameSource({ fixtureId: 'synthetic/sequence-3', fps: 2, loop: false });
    const frames = await collect(source, 5000);
    expect(frames).toHaveLength(3);
    expect(source.state).toBe('stopped');
  });

  it('defaults to 5 fps', async () => {
    const source = new FakeFrameSource({ fixtureId: 'synthetic/gradient' });
    const frames = await collect(source, 1000);
    expect(frames).toHaveLength(6);
    await source.stop();
  });

  it('fails with fixture-not-found for an unknown ID and emits no frame', async () => {
    const source = new FakeFrameSource({ fixtureId: 'synthetic/does-not-exist' });
    const frames: Frame[] = [];
    const errors: FrameSourceError[] = [];
    source.subscribe((f) => frames.push(f));
    source.onError((e) => errors.push(e));
    await expect(source.start()).rejects.toMatchObject({ code: 'fixture-not-found' });
    await jest.advanceTimersByTimeAsync(2000);
    expect(source.state).toBe('failed');
    expect(frames).toEqual([]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain('synthetic/does-not-exist');
    expect(errors[0]?.fixtureId).toBe('synthetic/does-not-exist');
  });

  it('fails with decode-failed for a corrupt fixture', async () => {
    const source = new FakeFrameSource({ fixtureId: 'x', loadFixture: () => Promise.resolve([new Uint8Array([1, 2, 3])]) });
    await expect(source.start()).rejects.toMatchObject({ code: 'decode-failed', fixtureId: 'x' });
  });

  // 002 A-16: a comma-separated list is replayed in order as one sequence.
  it('replays a fixture list in order as one sequence, stopping on the last frame with loop false', async () => {
    const source = new FakeFrameSource({ fixtureId: 'synthetic/gradient,synthetic/sequence-3', fps: 10, loop: false });
    const refs: unknown[] = [];
    source.subscribe(() => refs.push(source.currentFrame));
    const frames = await collect(source, 2000);
    expect(frames).toHaveLength(4);
    expect(frames.map((f) => f.sequence)).toEqual([0, 1, 2, 3]);
    expect(frames.every((f) => f.sourceId === 'synthetic/gradient,synthetic/sequence-3')).toBe(true);
    expect(frames.map((f) => sha256Hex(f.data))).toEqual([pixelHash('gradient.png'), ...[1, 2, 3].map((n) => pixelHash('sequence-3', `frame-${n}.png`))]);
    expect(refs).toEqual([
      { fixtureId: 'synthetic/gradient', frameIndex: 0 },
      { fixtureId: 'synthetic/sequence-3', frameIndex: 0 },
      { fixtureId: 'synthetic/sequence-3', frameIndex: 1 },
      { fixtureId: 'synthetic/sequence-3', frameIndex: 2 },
    ]);
    expect(source.state).toBe('stopped');
  });

  it('fails with fixture-not-found naming the unknown ID in a list', async () => {
    const source = new FakeFrameSource({ fixtureId: 'synthetic/gradient,synthetic/nope' });
    await expect(source.start()).rejects.toMatchObject({ code: 'fixture-not-found', fixtureId: 'synthetic/nope' });
  });

  it('fixtureIdList splits and trims a list', () => {
    expect(fixtureIdList('a, b,c')).toEqual(['a', 'b', 'c']);
    expect(fixtureIdList('a')).toEqual(['a']);
  });

  it('exposes its rate and has no current frame before starting', () => {
    const source = new FakeFrameSource({ fixtureId: 'x', fps: 15 });
    expect(source.rate).toBe(15);
    expect(source.currentFrame).toBeUndefined();
  });

  it('contains the FACEBREAK_FAKE_FRAME_SOURCE sentinel in its source', () => {
    const text = readFileSync(join(__dirname, 'fake-frame-source.ts'), 'utf8');
    expect(text).toContain('FACEBREAK_FAKE_FRAME_SOURCE');
  });

  // 009 FR-010: the release-guard marker must be a runtime value so the bundler keeps it.
  it('uses FACEBREAK_FAKE_FRAME_SOURCE as its runtime kind (release-guard marker)', () => {
    const source = new FakeFrameSource({ fixtureId: 'x', loadFixture: () => Promise.resolve(undefined) });
    expect(source.kind).toBe('FACEBREAK_FAKE_FRAME_SOURCE');
  });
});
