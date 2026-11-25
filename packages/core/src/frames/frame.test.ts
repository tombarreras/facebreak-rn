import { describe, expect, it } from '@jest/globals';

import { validateFrame, validateFrameSequence } from './frame.ts';
import type { Frame } from './frame-source.ts';

function frame(partial: Partial<Frame> = {}): Frame {
  const width = partial.width ?? 2;
  const height = partial.height ?? 2;
  return {
    width,
    height,
    data: new Uint8Array(Math.max(0, width * height * 4)),
    sequence: 0,
    timestampMs: 100,
    sourceId: 'synthetic/gradient',
    ...partial,
  };
}

describe('validateFrame', () => {
  it('accepts a valid first frame', () => {
    expect(validateFrame(frame())).toEqual([]);
  });

  it.each([0, -1])('rejects width %d', (width) => {
    expect(validateFrame(frame({ width, data: new Uint8Array(0) }))).toEqual(
      expect.arrayContaining([expect.stringContaining('width')]),
    );
  });

  it.each([0, -3])('rejects height %d', (height) => {
    expect(validateFrame(frame({ height, data: new Uint8Array(0) }))).toEqual(
      expect.arrayContaining([expect.stringContaining('height')]),
    );
  });

  it('rejects data whose length is not width*height*4', () => {
    expect(validateFrame(frame({ data: new Uint8Array(15) }))).toEqual([expect.stringContaining('data.length')]);
  });

  it('requires the first frame to have sequence 0', () => {
    expect(validateFrame(frame({ sequence: 1 }))).toEqual([expect.stringContaining('sequence must be 0')]);
  });

  it('requires the sequence to grow by 1', () => {
    const first = frame();
    expect(validateFrame(frame({ sequence: 1, timestampMs: 200 }), first)).toEqual([]);
    expect(validateFrame(frame({ sequence: 2, timestampMs: 200 }), first)).toEqual([expect.stringContaining('sequence must be 1')]);
  });

  it('rejects a timestamp that goes backwards, and allows an equal one', () => {
    const first = frame({ timestampMs: 500 });
    expect(validateFrame(frame({ sequence: 1, timestampMs: 499 }), first)).toEqual([expect.stringContaining('backwards')]);
    expect(validateFrame(frame({ sequence: 1, timestampMs: 500 }), first)).toEqual([]);
  });

  it('requires a non-empty sourceId that does not change', () => {
    expect(validateFrame(frame({ sourceId: '' }))).toEqual([expect.stringContaining('sourceId')]);
    expect(validateFrame(frame({ sequence: 1, sourceId: 'camera' }), frame())).toEqual([expect.stringContaining('sourceId')]);
  });
});

describe('validateFrameSequence', () => {
  it('validates each frame against the one before it', () => {
    const frames = [frame(), frame({ sequence: 1, timestampMs: 150 }), frame({ sequence: 3, timestampMs: 120 })];
    expect(validateFrameSequence(frames)).toEqual([
      expect.stringContaining('frame 2: sequence must be 2'),
      expect.stringContaining('frame 2: timestampMs went backwards'),
    ]);
  });
});
