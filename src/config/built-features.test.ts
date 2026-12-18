import { BUILT_FEATURES } from './built-features';

describe('BUILT_FEATURES (A-14)', () => {
  it('is empty in 002: Gallery, Take Picture, Share, premium status and settings are hidden', () => {
    expect([...BUILT_FEATURES]).toEqual([]);
  });
});
