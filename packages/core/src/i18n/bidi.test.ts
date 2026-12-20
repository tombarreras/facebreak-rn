// 008 FR-018: bidi isolation of placeholder values (tasks T010).
import { describe, expect, it } from '@jest/globals';

import { firstStrongDirection, FIRST_STRONG_ISOLATE, isolate, POP_DIRECTIONAL_ISOLATE } from './bidi.ts';

describe('isolate', () => {
  it('exports the isolate characters', () => {
    expect(FIRST_STRONG_ISOLATE).toBe('\u2068');
    expect(POP_DIRECTIONAL_ISOLATE).toBe('\u2069');
  });

  it('wraps a Latin value in an RTL paragraph', () => {
    expect(isolate('FaceBreak', 'rtl')).toBe('\u2068FaceBreak\u2069');
  });

  it('leaves a value alone when it already has the paragraph direction', () => {
    expect(isolate('FaceBreak', 'ltr')).toBe('FaceBreak');
    expect(isolate('العمر', 'rtl')).toBe('العمر');
  });

  it('wraps an Arabic value in an LTR paragraph', () => {
    expect(isolate('العمر', 'ltr')).toBe('\u2068العمر\u2069');
  });

  it('leaves digits and punctuation alone (no strong character)', () => {
    expect(isolate('45 %', 'rtl')).toBe('45 %');
    expect(firstStrongDirection('12, 3')).toBeNull();
  });

  it('never wraps twice', () => {
    const once = isolate('FaceBreak', 'rtl');
    expect(isolate(once, 'rtl')).toBe(once);
  });
});
