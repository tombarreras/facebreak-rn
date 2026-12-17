import { describe, expect, it } from '@jest/globals';

import type { Frame, FrameSourceError, FrameSourceState } from './frame-source.ts';
import { fixtureFrameIndex, FrameSourceController, nextState } from './state-machine.ts';

describe('nextState', () => {
  it('follows idle -> starting -> running -> stopped', () => {
    let state: FrameSourceState = 'idle';
    state = nextState(state, 'start');
    expect(state).toBe('starting');
    state = nextState(state, 'first-frame');
    expect(state).toBe('running');
    state = nextState(state, 'stop');
    expect(state).toBe('stopped');
  });

  it('treats start() while running as a no-op', () => {
    expect(nextState('running', 'start')).toBe('running');
    expect(nextState('starting', 'start')).toBe('starting');
  });

  it('makes stop() idempotent', () => {
    expect(nextState('stopped', 'stop')).toBe('stopped');
    expect(nextState('idle', 'stop')).toBe('stopped');
  });

  it('keeps failed terminal', () => {
    for (const event of ['start', 'first-frame', 'stop', 'end', 'error'] as const) {
      expect(nextState('failed', event)).toBe('failed');
    }
  });

  it('fails from starting or running on an error', () => {
    expect(nextState('starting', 'error')).toBe('failed');
    expect(nextState('running', 'error')).toBe('failed');
  });

  it('ends a non-looping sequence in stopped', () => {
    expect(nextState('running', 'end')).toBe('stopped');
  });
});

describe('fixtureFrameIndex', () => {
  it('loops when loop is true', () => {
    expect([0, 1, 2, 3, 4].map((t) => fixtureFrameIndex(t, 3, true))).toEqual([0, 1, 2, 0, 1]);
  });

  it('ends after the last frame when loop is false', () => {
    expect([0, 1, 2, 3].map((t) => fixtureFrameIndex(t, 3, false))).toEqual([0, 1, 2, undefined]);
  });

  it('has no frame for an empty fixture', () => {
    expect(fixtureFrameIndex(0, 0, true)).toBeUndefined();
  });
});

describe('FrameSourceController', () => {
  const pixels = { width: 1, height: 1, data: new Uint8Array(4) };

  it('numbers frames from 0, stamps them monotonically and sets running on the first frame', () => {
    const clock = [10, 20, 15];
    const controller = new FrameSourceController({ sourceId: 'synthetic/gradient', now: () => clock.shift() ?? 99 });
    const frames: Frame[] = [];
    controller.subscribe((f) => frames.push(f));
    controller.apply('start');
    controller.emit(pixels);
    expect(controller.state).toBe('running');
    controller.emit(pixels);
    controller.emit(pixels);
    expect(frames.map((f) => f.sequence)).toEqual([0, 1, 2]);
    expect(frames.map((f) => f.timestampMs)).toEqual([10, 20, 20]);
    expect(frames.every((f) => f.sourceId === 'synthetic/gradient')).toBe(true);
  });

  it('stamps a frame with its capture time when given, still monotonically (002 A-41)', () => {
    const controller = new FrameSourceController({ sourceId: 'camera', now: () => 500 });
    controller.apply('start');
    expect(controller.emit(pixels, 100)?.timestampMs).toBe(100);
    expect(controller.emit(pixels, 133)?.timestampMs).toBe(133);
    expect(controller.emit(pixels, 120)?.timestampMs).toBe(133);
    expect(controller.emit(pixels)?.timestampMs).toBe(500);
  });

  it('does not emit before start or after stop', () => {
    const controller = new FrameSourceController({ sourceId: 'camera', now: () => 0 });
    const frames: Frame[] = [];
    controller.subscribe((f) => frames.push(f));
    expect(controller.emit(pixels)).toBeUndefined();
    controller.apply('start');
    controller.emit(pixels);
    controller.apply('stop');
    controller.emit(pixels);
    expect(frames).toHaveLength(1);
  });

  it('notifies error listeners once and stays failed, also for late subscribers', () => {
    const controller = new FrameSourceController({ sourceId: 'synthetic/x', now: () => 0 });
    const errors: FrameSourceError[] = [];
    controller.onError((e) => errors.push(e));
    controller.apply('start');
    const error: FrameSourceError = { code: 'fixture-not-found', message: 'no synthetic/x', fixtureId: 'synthetic/x' };
    controller.fail(error);
    controller.fail({ code: 'decode-failed', message: 'second' });
    expect(errors).toEqual([error]);
    expect(controller.state).toBe('failed');
    const late: FrameSourceError[] = [];
    controller.onError((e) => late.push(e));
    expect(late).toEqual([error]);
    controller.apply('start');
    expect(controller.state).toBe('failed');
  });

  it('stops delivering to an unsubscribed listener', () => {
    const controller = new FrameSourceController({ sourceId: 'camera', now: () => 0 });
    const frames: Frame[] = [];
    const unsubscribe = controller.subscribe((f) => frames.push(f));
    controller.apply('start');
    controller.emit(pixels);
    unsubscribe();
    controller.emit(pixels);
    expect(frames).toHaveLength(1);
  });
});
