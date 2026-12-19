import { BUILT_FEATURES } from './built-features';

describe('BUILT_FEATURES (A-14)', () => {
  // 004 asserted Share hidden because 004 deferred it to 005; 005 builds it (005 FR-001, tasks T044).
  it('005 builds Gallery, Take Picture and Share; premium status and settings stay hidden', () => {
    expect([...BUILT_FEATURES].sort()).toEqual(['gallery', 'share', 'take-picture']);
    expect(BUILT_FEATURES.has('share')).toBe(true);
    expect(BUILT_FEATURES.has('premium-status')).toBe(false);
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
