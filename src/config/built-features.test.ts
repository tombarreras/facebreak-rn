import { BUILT_FEATURES } from './built-features';

describe('BUILT_FEATURES (A-14)', () => {
  it('004 builds Gallery and Take Picture; Share, premium status and settings stay hidden', () => {
    expect([...BUILT_FEATURES].sort()).toEqual(['gallery', 'take-picture']);
    expect(BUILT_FEATURES.has('share')).toBe(false);
    expect(BUILT_FEATURES.has('premium-status')).toBe(false);
    expect(BUILT_FEATURES.has('settings')).toBe(false);
  });
});
