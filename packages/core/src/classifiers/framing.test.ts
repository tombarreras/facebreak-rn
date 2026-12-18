import { describe, expect, it } from '@jest/globals';

import { CATALOGUE } from './catalogue.ts';
import { framingLines } from './framing.ts';

describe('framingLines (data-model.md § Framing)', () => {
  it('is empty without result lines, for every classifier (FR-031)', () => {
    for (const c of CATALOGUE) expect(framingLines(c.id, 0)).toEqual([]);
  });

  it('is the entertainment line for every classifier but Ancestry (FR-029)', () => {
    for (const c of CATALOGUE.filter((x) => x.id !== 'ancestry')) expect(framingLines(c.id, 2)).toEqual(['framing.entertainment']);
    expect(framingLines('test-top-label', 1)).toEqual(['framing.entertainment']);
  });

  it('adds the Ancestry line for Ancestry (FR-030)', () => {
    expect(framingLines('ancestry', 1)).toEqual(['framing.entertainment', 'framing.ancestry']);
  });
});
