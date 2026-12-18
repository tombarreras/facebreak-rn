import { describe, expect, it } from '@jest/globals';

import { canSwitchLens, cameraSetFromPositions, defaultLens, hasAnyCamera, isMirrored, otherLens } from './lens.ts';

describe('defaultLens (FR-007)', () => {
  it('prefers front, then back, else null', () => {
    expect(defaultLens({ front: true, back: true })).toBe('front');
    expect(defaultLens({ front: true, back: false })).toBe('front');
    expect(defaultLens({ front: false, back: true })).toBe('back');
    expect(defaultLens({ front: false, back: false })).toBeNull();
  });
});

describe('canSwitchLens (FR-009)', () => {
  it('is true only with both cameras', () => {
    expect(canSwitchLens({ front: true, back: true })).toBe(true);
    expect(canSwitchLens({ front: true, back: false })).toBe(false);
    expect(canSwitchLens({ front: false, back: true })).toBe(false);
    expect(canSwitchLens({ front: false, back: false })).toBe(false);
  });
});

describe('isMirrored (FR-008)', () => {
  it('mirrors only the front lens', () => {
    expect(isMirrored('front')).toBe(true);
    expect(isMirrored('back')).toBe(false);
    expect(isMirrored(null)).toBe(false);
  });

  it('otherLens swaps', () => {
    expect(otherLens('front')).toBe('back');
    expect(otherLens('back')).toBe('front');
  });
});

describe('cameraSetFromPositions (A-15)', () => {
  it('maps front and back', () => {
    expect(cameraSetFromPositions(['front', 'back', 'back'])).toEqual({ front: true, back: true });
    expect(cameraSetFromPositions(['front'])).toEqual({ front: true, back: false });
    expect(cameraSetFromPositions([])).toEqual({ front: false, back: false });
  });

  it('counts an external camera as back only when there is no built-in back camera', () => {
    expect(cameraSetFromPositions(['front', 'external'])).toEqual({ front: true, back: true });
    expect(cameraSetFromPositions(['external'])).toEqual({ front: false, back: true });
    expect(cameraSetFromPositions(['unspecified'])).toEqual({ front: false, back: false });
    expect(hasAnyCamera({ front: false, back: false })).toBe(false);
  });
});
