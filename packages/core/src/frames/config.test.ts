import { describe, expect, it } from '@jest/globals';

import { assertFrameSourceAllowed, DEFAULT_CAMERA_FPS, FrameSourceConfigError, parseFrameSourceConfig } from './config.ts';

describe('parseFrameSourceConfig', () => {
  it('fills in the defaults: fps 5 and loop true for the fake source, fps 30 for the camera (002 A-13, A-41)', () => {
    expect(parseFrameSourceConfig({ kind: 'fake', fixtureId: 'synthetic/gradient' })).toEqual({
      kind: 'fake',
      fixtureId: 'synthetic/gradient',
      fps: 5,
      loop: true,
    });
    expect(parseFrameSourceConfig({ kind: 'camera' })).toEqual({ kind: 'camera', fps: DEFAULT_CAMERA_FPS });
    expect(DEFAULT_CAMERA_FPS).toBe(30);
  });

  it('accepts fps from 1 to 30, also as strings from launch arguments', () => {
    expect(parseFrameSourceConfig({ kind: 'camera', fps: 1 }).fps).toBe(1);
    expect(parseFrameSourceConfig({ kind: 'camera', fps: 30 }).fps).toBe(30);
    expect(parseFrameSourceConfig({ kind: 'fake', fixtureId: 'x', fps: '2' }).fps).toBe(2);
  });

  it.each([0, 0.5, 31, -1, Number.NaN, 'fast', ''])('rejects fps %p', (fps) => {
    expect(() => parseFrameSourceConfig({ kind: 'camera', fps })).toThrow(FrameSourceConfigError);
  });

  it('parses loop, including the strings "true" and "false"', () => {
    expect(parseFrameSourceConfig({ kind: 'fake', fixtureId: 'x', loop: false })).toMatchObject({ loop: false });
    expect(parseFrameSourceConfig({ kind: 'fake', fixtureId: 'x', loop: 'false' })).toMatchObject({ loop: false });
    expect(parseFrameSourceConfig({ kind: 'fake', fixtureId: 'x', loop: 'true' })).toMatchObject({ loop: true });
    expect(() => parseFrameSourceConfig({ kind: 'fake', fixtureId: 'x', loop: 'yes' })).toThrow(/loop/);
  });

  it('requires fixtureId for fake', () => {
    expect(() => parseFrameSourceConfig({ kind: 'fake' })).toThrow(/fixtureId/);
    expect(() => parseFrameSourceConfig({ kind: 'fake', fixtureId: '  ' })).toThrow(/fixtureId/);
  });

  it('rejects an unknown kind', () => {
    expect(() => parseFrameSourceConfig({ kind: 'screen' })).toThrow(/kind/);
  });
});

describe('assertFrameSourceAllowed', () => {
  const fake = { kind: 'fake', fixtureId: 'synthetic/gradient' } as const;

  it('throws for the fake source in production (FR-006)', () => {
    expect(() => assertFrameSourceAllowed(fake, 'production')).toThrow(/production/);
  });

  it.each(['development', 'test'] as const)('allows the fake source in %s', (variant) => {
    expect(() => assertFrameSourceAllowed(fake, variant)).not.toThrow();
  });

  it('allows the camera in every variant', () => {
    for (const variant of ['development', 'test', 'production'] as const) {
      expect(() => assertFrameSourceAllowed({ kind: 'camera' }, variant)).not.toThrow();
    }
  });
});
