import { BUILT_FEATURES } from './built-features';

describe('BUILT_FEATURES (A-14)', () => {
  // 005 asserted premium status hidden because 005 deferred it to 006; 006 builds it (006 FR-020,
  // tasks T048). Settings stays hidden until 007.
  it('006 builds Gallery, Take Picture, Share and the premium status; settings stays hidden', () => {
    expect([...BUILT_FEATURES].sort()).toEqual(['gallery', 'premium-status', 'share', 'take-picture']);
    expect(BUILT_FEATURES.has('share')).toBe(true);
    expect(BUILT_FEATURES.has('premium-status')).toBe(true);
    expect(BUILT_FEATURES.has('settings')).toBe(false);
  });

  it('is one set for every variant: test and production builds show the same entries', () => {
    // The module reads no variant: the same set is compiled into test and production builds.
    jest.isolateModules(() => {
      const again = jest.requireActual<typeof import('./built-features')>('./built-features').BUILT_FEATURES;
      expect([...again].sort()).toEqual([...BUILT_FEATURES].sort());
    });
  });
});
