import { describe, expect, it } from '@jest/globals';

import type { BuiltFeature } from '../live/screen-state.ts';
import { stillBottomBarEntries } from './bottom-bar.ts';

const ALL: ReadonlySet<BuiltFeature> = new Set(['gallery', 'take-picture', 'share']);
const NONE: ReadonlySet<BuiltFeature> = new Set();
const BOTH = { front: true, back: true };
const visible = (entries: ReturnType<typeof stillBottomBarEntries>) => entries.filter((e) => e.visible).map((e) => e.id);

describe('stillBottomBarEntries (FR-008)', () => {
  it('lists every entry in FR-008 order', () => {
    expect(stillBottomBarEntries(BOTH, ALL).map((e) => e.id)).toEqual(['live', 'gallery', 'take-picture', 'classifier-picker', 'share']);
  });

  it('live and the picker are always visible', () => {
    expect(visible(stillBottomBarEntries({ front: false, back: false }, NONE))).toEqual(['live', 'classifier-picker']);
  });

  it('gallery iff built', () => {
    expect(visible(stillBottomBarEntries(BOTH, new Set(['gallery'])))).toContain('gallery');
    expect(visible(stillBottomBarEntries(BOTH, NONE))).not.toContain('gallery');
  });

  it.each([
    ['front and back', BOTH, true],
    ['front only', { front: true, back: false }, true],
    ['back only', { front: false, back: true }, true],
    ['none', { front: false, back: false }, false],
    ['unknown', 'unknown' as const, true],
  ])('take-picture with cameras %s: %p (FR-004)', (_name, cameras, shown) => {
    expect(visible(stillBottomBarEntries(cameras, ALL)).includes('take-picture')).toBe(shown);
    expect(visible(stillBottomBarEntries(cameras, NONE)).includes('take-picture')).toBe(false);
  });

  it('share iff built (A-17)', () => {
    expect(visible(stillBottomBarEntries(BOTH, ALL))).toContain('share');
    expect(visible(stillBottomBarEntries(BOTH, new Set(['gallery', 'take-picture'])))).not.toContain('share');
  });
});
