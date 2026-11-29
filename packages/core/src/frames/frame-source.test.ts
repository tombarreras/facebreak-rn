import { describe, expect, it } from '@jest/globals';

import { CAMERA_SOURCE_ID, FrameSourceFailure, isFrameSourceError } from './frame-source.ts';

describe('isFrameSourceError', () => {
  it.each([
    [{ code: 'fixture-not-found', message: 'fixture synthetic/x not found' }],
    [{ code: 'decode-failed', message: 'bad PNG', fixtureId: 'synthetic/x' }],
    [new FrameSourceFailure({ code: 'camera-unavailable', message: 'no camera' })],
  ])('accepts %p', (value) => {
    expect(isFrameSourceError(value)).toBe(true);
  });

  it.each([
    [null],
    [undefined],
    ['fixture-not-found'],
    [42],
    [{}],
    [{ code: 'decode-failed' }],
    [{ message: 'no code' }],
    [{ code: 1, message: 'numeric code' }],
    [{ code: 'decode-failed', message: 2 }],
  ])('rejects %p', (value) => {
    expect(isFrameSourceError(value)).toBe(false);
  });
});

describe('FrameSourceFailure', () => {
  it('is an Error that carries the code, message and fixture ID', () => {
    const failure = new FrameSourceFailure({ code: 'fixture-not-found', message: 'fixture synthetic/x not found', fixtureId: 'synthetic/x' });
    expect(failure).toBeInstanceOf(Error);
    expect(failure).toBeInstanceOf(FrameSourceFailure);
    expect(failure.name).toBe('FrameSourceFailure');
    expect(failure.code).toBe('fixture-not-found');
    expect(failure.message).toBe('fixture synthetic/x not found');
    expect(failure.fixtureId).toBe('synthetic/x');
  });

  it('leaves fixtureId unset when the error has none', () => {
    const failure = new FrameSourceFailure({ code: 'permission-denied', message: 'camera permission denied' });
    expect(failure.code).toBe('permission-denied');
    expect(failure.fixtureId).toBeUndefined();
  });
});

describe('CAMERA_SOURCE_ID', () => {
  it('is "camera"', () => {
    expect(CAMERA_SOURCE_ID).toBe('camera');
  });
});
