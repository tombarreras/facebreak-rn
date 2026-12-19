// Text measurement and wrapping (contracts/share-core.md § text-layout.ts; research §6, A-19;
// tasks T006).
import { describe, expect, it } from '@jest/globals';

import { RESULT_FONT_SIZE_SMALL } from '../live/mapping.ts';
import { ENTERTAINMENT, FAKE_METRICS, liveSnapshot } from './test-data.ts';
import { fitDisclaimer, MEASURE_REFERENCE_PX, textMetricsFrom, textToMeasure, wordsOf, WRAP_SAFETY, wrapWords } from './text-layout.ts';

const mono = (size: number) => (text: string) => FAKE_METRICS.width(text, 'regular', false, size);
const words = (text: string) => wordsOf(text).map((t) => ({ text: t, italic: false }));

describe('textToMeasure', () => {
  it('lists each distinct word once per style, the space per style and every character', () => {
    const snapshot = liveSnapshot({ lines: ['Apparent age: 35', 'age age'] });
    const { items } = textToMeasure(snapshot);
    const keys = items.map((i) => `${i.weight}|${i.italic}|${i.text}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(items.filter((i) => i.text === 'age' && i.weight === 'semibold')).toHaveLength(1);
    expect(items).toContainEqual({ text: 'age:', weight: 'semibold', italic: false });
    expect(items).toContainEqual({ text: 'a', weight: 'semibold', italic: false });
    expect(items).toContainEqual({ text: ' ', weight: 'semibold', italic: false });
    expect(items).toContainEqual({ text: ' ', weight: 'regular', italic: false });
    expect(items).toContainEqual({ text: ' ', weight: 'regular', italic: true });
    expect(items).toContainEqual({ text: 'FaceBreak', weight: 'regular', italic: true });
    expect(items).toContainEqual({ text: 'prediction', weight: 'regular', italic: false });
    expect(items).toContainEqual({ text: 'scientific.', weight: 'regular', italic: false });
    // Only the three styles are used.
    expect(new Set(items.map((i) => `${i.weight}|${i.italic}`))).toEqual(new Set(['semibold|false', 'regular|false', 'regular|true']));
  });

  it('measures every run of same-style header words whole, so a drawn segment has its own width (005 A-39)', () => {
    const request = textToMeasure(liveSnapshot());
    expect(request.items).toContainEqual({ text: 'Age prediction brought to you by', weight: 'regular', italic: false });
    expect(request.items).toContainEqual({ text: 'brought to you', weight: 'regular', italic: false });
    // Measured whole wider than its words and spaces summed, as Arabic text is on iOS: the whole wins.
    const widths = request.items.map((i) => (i.text === 'Age prediction brought to you by' ? 1000 : i.text.length));
    const metrics = textMetricsFrom(request, widths);
    expect(metrics.width('Age prediction brought to you by', 'regular', false, MEASURE_REFERENCE_PX)).toBe(1000);
  });
});

describe('textMetricsFrom', () => {
  const request = { items: [{ text: 'ab', weight: 'regular' as const, italic: false }, { text: 'a', weight: 'regular' as const, italic: false }, { text: 'b', weight: 'regular' as const, italic: false }, { text: ' ', weight: 'regular' as const, italic: false }] };

  it('scales linearly from MEASURE_REFERENCE_PX', () => {
    const m = textMetricsFrom(request, [110, 50, 40, 25]);
    expect(MEASURE_REFERENCE_PX).toBe(100);
    expect(m.width('ab', 'regular', false, 100)).toBe(110);
    expect(m.width('ab', 'regular', false, 20)).toBeCloseTo(22);
    // Unmeasured combinations: words plus spaces, characters.
    expect(m.width('ab ab', 'regular', false, 100)).toBe(110 + 25 + 110);
    expect(m.width('ba', 'regular', false, 100)).toBe(90);
    expect(m.width('', 'regular', false, 100)).toBe(0);
  });

  it('throws on a length mismatch and on unmeasured text', () => {
    expect(() => textMetricsFrom(request, [1, 2])).toThrow(/Expected 4/);
    expect(() => textMetricsFrom(request, [1, 2, Number.NaN, 4])).toThrow(/Invalid/);
    const m = textMetricsFrom(request, [110, 50, 40, 25]);
    expect(() => m.width('z', 'regular', false, 10)).toThrow(/not measured/);
    expect(() => m.width('a', 'semibold', false, 10)).toThrow(/not measured/);
  });
});

describe('wrapWords', () => {
  it('keeps a line that fits within the 2 % margin', () => {
    const text = 'Apparent age: 35'; // 16 chars at 0.55 → 8.8 px per size 1
    const w = mono(10)(text); // 88
    expect(wrapWords(words(text), mono(10), w * WRAP_SAFETY)).toHaveLength(1);
    expect(wrapWords(words(text), mono(10), w * WRAP_SAFETY - 0.01)).toHaveLength(2);
  });

  it('wraps greedily and indents continuation lines by the indent', () => {
    const lines = wrapWords(words('aaaa bbbb cccc dddd'), mono(10), 60, { indent: 10 });
    // 'aaaa bbbb' = 9 chars = 49.5 px; with margin 50.49 ≤ 60. Then the next lines are 50 wide.
    expect(lines.map((l) => l.segments.map((s) => s.text).join(''))).toEqual(['aaaa bbbb', 'cccc', 'dddd']);
    expect(lines.map((l) => l.indent)).toEqual([0, 10, 10]);
    expect(lines.every((l) => l.joinNext === ' ')).toBe(true);
    expect(lines.every((l) => l.width * WRAP_SAFETY <= 60 - l.indent)).toBe(true);
  });

  it('breaks a single over-long word by characters, joined with no space', () => {
    const lines = wrapWords(words('xx abcdefghij yy'), mono(10), 30);
    const texts = lines.map((l) => l.segments[0]?.text);
    expect(texts.join('')).toBe('xxabcdefghijyy'.replace('xx', 'xx'));
    expect(lines[0]?.segments[0]?.text).toBe('xx');
    // Every line fits.
    expect(lines.every((l) => l.width * WRAP_SAFETY <= 30)).toBe(true);
    // Reconstruct with the joins.
    const rebuilt = lines.map((l, i) => l.segments.map((s) => s.text).join(' ') + (i < lines.length - 1 ? l.joinNext : '')).join('');
    expect(rebuilt).toBe('xx abcdefghij yy');
  });

  it('merges words of one style and splits styles into segments with offsets', () => {
    const measure = (text: string, italic: boolean) => (italic ? 1.1 : 1) * mono(10)(text);
    const [line] = wrapWords([{ text: 'by', italic: false }, { text: 'you', italic: false }, { text: 'Logo', italic: true }], measure, 1000);
    expect(line?.segments.map((s) => [s.text, s.italic])).toEqual([
      ['by you', false],
      ['Logo', true],
    ]);
    expect(line?.segments[1]?.offset).toBeCloseTo(mono(10)('by you') + 1.1 * mono(10)(' '));
  });

  it('starts a segment after the previous segment measured whole, not its summed words (005 A-39)', () => {
    // Spaces inside a run measure wider than a lone space, as Arabic text does on iOS.
    const measure = (text: string) => (text === ' ' ? 10 : text.replace(/ /g, '').length * 10 + (text.split(' ').length - 1) * 15);
    const [line] = wrapWords([{ text: 'aa', italic: false }, { text: 'bb', italic: false }, { text: 'Logo', italic: true }], measure, 1000);
    expect(line?.segments.map((s) => [s.text, s.offset])).toEqual([
      ['aa bb', 0],
      ['Logo', 55 + 10],
    ]);
  });
});

describe('fitDisclaimer', () => {
  const measure = (text: string, size: number) => FAKE_METRICS.width(text, 'regular', false, size);

  it('keeps one line at the base size when it fits', () => {
    const fitted = fitDisclaimer([ENTERTAINMENT], measure, 2000, 16.5, 13.5);
    expect(fitted.size).toBe(16.5);
    expect(fitted.groups[0]).toHaveLength(1);
  });

  it('shrinks until the widest line fits, then wraps at the floor (clarify "Disclaimer overflow")', () => {
    const base = 16.5;
    const floor = 0.75 * RESULT_FONT_SIZE_SMALL;
    const full = measure(ENTERTAINMENT, base);
    const shrunk = fitDisclaimer([ENTERTAINMENT], measure, full * 0.9, base, floor);
    expect(shrunk.size).toBeLessThan(base);
    expect(shrunk.size).toBeGreaterThanOrEqual(floor);
    expect(shrunk.groups[0]).toHaveLength(1);
    const wrapped = fitDisclaimer([ENTERTAINMENT], measure, 200, base, floor);
    expect(wrapped.size).toBe(floor);
    expect(wrapped.groups[0]!.length).toBeGreaterThan(1);
    expect(wrapped.groups[0]!.every((l) => l.width * WRAP_SAFETY <= 200)).toBe(true);
  });

  it('never grows above the base size when the floor is above it', () => {
    expect(fitDisclaimer([ENTERTAINMENT], measure, 100, 10, 20).size).toBe(10);
  });
});
