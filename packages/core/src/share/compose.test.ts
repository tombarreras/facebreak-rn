// The share composition (contracts/share-core.md § compose.ts; research §7; data-model.md § Share
// composition invariants; FR-008, FR-010 to FR-017; tasks T007). Deterministic fake metrics:
// 0.55 × size × length.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from '@jest/globals';

import { CATALOGUE } from '../classifiers/catalogue.ts';
import { classifierName } from '../classifiers/definition.ts';
import { framingLines } from '../classifiers/framing.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import { EN } from '../i18n/en.ts';
import { localizationFor } from '../i18n/locales.ts';
import { RESULT_FONT_SIZE, RESULT_FONT_SIZE_SMALL } from '../live/mapping.ts';
import { renderPlan } from '../still/viewport.ts';
import type { ShareComposition, TextRun } from './compose.ts';
import {
  BAND_COLOR,
  composeShare,
  LINE_ASCENT,
  LINE_DESCENT,
  MIN_FIT_TEXT_PX,
  SHARE_MAX_SIDE,
  ShareLayoutError,
  shareOutputSize,
} from './compose.ts';
import { headerText } from './header.ts';
import type { ShareSnapshot } from './snapshot.ts';
import { ANCESTRY_LINE, ENTERTAINMENT, FAKE_METRICS, frame, liveSnapshot, stillSnapshot } from './test-data.ts';
import { WRAP_SAFETY } from './text-layout.ts';

const width = (run: TextRun) => FAKE_METRICS.width(run.text, run.weight, run.italic, run.size);

function runBox(run: TextRun): Rect {
  const w = width(run);
  const left = run.align === 'left' ? run.x : run.x - w;
  return { left, right: left + w, top: run.baseline - LINE_ASCENT * run.size, bottom: run.baseline + LINE_DESCENT * run.size };
}

const inside = (r: Rect, c: ShareComposition) => r.left >= -1e-6 && r.top >= -1e-6 && r.right <= c.width + 1e-6 && r.bottom <= c.height + 1e-6;
const overlaps = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

function blockOf(runs: readonly TextRun[]): Rect {
  const boxes = runs.map(runBox);
  return {
    left: Math.min(...boxes.map((b) => b.left)),
    top: Math.min(...boxes.map((b) => b.top)),
    right: Math.max(...boxes.map((b) => b.right)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

/** FR-016: in bounds and no overlap between header band, result block and disclaimer band. */
function expectFr016(c: ShareComposition) {
  for (const run of c.texts) expect(inside(runBox(run), c)).toBe(true);
  for (const band of c.bands) expect(inside(band.rect, c)).toBe(true);
  const [header, disclaimer] = c.bands;
  const result = blockOf(c.texts.filter((t) => t.role === 'result'));
  expect(header && overlaps(header.rect, result)).toBe(false);
  expect(disclaimer && overlaps(disclaimer.rect, result)).toBe(false);
  expect(header && disclaimer && overlaps(header.rect, disclaimer.rect)).toBe(false);
  for (const run of c.texts) expect(run.size).toBeGreaterThanOrEqual(MIN_FIT_TEXT_PX - 1e-9);
}

/** The result runs joined per original line (one run per wrapped line, joined with spaces). */
function resultLines(c: ShareComposition): string[] {
  const groups = new Map<number, string[]>();
  for (const run of c.texts.filter((t) => t.role === 'result')) groups.set(run.group, [...(groups.get(run.group) ?? []), run.text]);
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, parts]) => parts.join(' '));
}

/** Header and logo runs in logical order, joined with spaces. */
function headerOf(c: ShareComposition): string {
  return c.texts
    .filter((t) => t.role === 'header' || t.role === 'logo')
    .map((t) => t.text)
    .join(' ');
}

describe('shareOutputSize (A-8)', () => {
  it('is round(viewSize × pixelRatio) below the cap', () => {
    expect(shareOutputSize({ width: 360.3, height: 640.2 }, 3)).toEqual({ width: 1081, height: 1921, scale: 3 });
  });

  it('scales uniformly to at most SHARE_MAX_SIDE', () => {
    const size = shareOutputSize({ width: 1000, height: 2000 }, 3);
    expect(Math.max(size.width, size.height)).toBe(SHARE_MAX_SIDE);
    expect(size.width / size.height).toBeCloseTo(0.5, 3);
    expect(size.scale).toBeCloseTo(SHARE_MAX_SIDE / 2000);
  });
});

describe('composeShare: layers (FR-010, FR-011, FR-015, FR-017)', () => {
  it('has the output size, quality 100, the #444444 background and the layer order', () => {
    const c = composeShare(liveSnapshot(), FAKE_METRICS);
    expect([c.width, c.height]).toEqual([1080, 1920]);
    expect(c.quality).toBe(100);
    expect(c.background).toBe('#444444');
    expect(c.photo.kind).toBe('frame');
    expect(c.box).not.toBeNull();
    expect(c.bands).toHaveLength(2);
    expect(c.bands.every((b) => b.color === BAND_COLOR && b.color === 'rgba(0,0,0,0.5)')).toBe(true);
    // Header band from the top, disclaimer band to the bottom.
    expect(c.bands[0]?.rect.top).toBe(0);
    expect(c.bands[1]?.rect.bottom).toBe(c.height);
    // Texts in draw order: result, header (with the logo), disclaimer.
    const roles = c.texts.map((t) => (t.role === 'logo' ? 'header' : t.role));
    const order = ['result', 'header', 'disclaimer'];
    expect([...roles].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(roles);
    expect(new Set(roles)).toEqual(new Set(order));
  });

  it('still: a working-copy layer from 004 renderPlan at SHARE_MAX_SIDE', () => {
    const snapshot = stillSnapshot({ viewSize: { width: 360, height: 640 }, pixelRatio: 3, viewport: { zoom: 2, panX: 30, panY: -40 } });
    const c = composeShare(snapshot, FAKE_METRICS);
    const plan = renderPlan(snapshot.image, snapshot.viewSize, snapshot.viewport, 3, SHARE_MAX_SIDE);
    expect(c.photo).toEqual({ kind: 'working-copy', path: snapshot.image.path, source: plan?.source, dest: plan?.dest });
    expect([c.width, c.height]).toEqual([plan?.frameWidth, plan?.frameHeight]);
  });

  it('still: an image panned out of view gives an empty plan (fill only)', () => {
    const c = composeShare(stillSnapshot({ viewport: { zoom: 1, panX: 5000, panY: 0 } }), FAKE_METRICS);
    expect(c.photo).toEqual({ kind: 'working-copy', path: 'file:///cache/still/1.jpg', source: null, dest: null });
  });

  it('live: the frame cover-fits the output; mirroring flips the photo and box, never the text (FR-008)', () => {
    const plain = composeShare(liveSnapshot({ mirrored: false }), FAKE_METRICS);
    const mirrored = composeShare(liveSnapshot({ mirrored: true }), FAKE_METRICS);
    // 480x360 into 1080x1920: scale 1920/360, width 2560, centred.
    const scale = 1920 / 360;
    expect(plain.photo).toEqual({ kind: 'frame', width: 480, height: 360, dest: { left: (1080 - 480 * scale) / 2, top: 0, right: (1080 + 480 * scale) / 2, bottom: 1920 }, mirrored: false });
    expect(mirrored.photo).toMatchObject({ kind: 'frame', mirrored: true });
    const a = plain.box!.rect;
    const b = mirrored.box!.rect;
    expect(b.left).toBeCloseTo(1080 - a.right);
    expect(b.right).toBeCloseTo(1080 - a.left);
    expect([b.top, b.bottom]).toEqual([a.top, a.bottom]);
    // Text runs are identical: nothing mirrored.
    expect(mirrored.texts).toEqual(plain.texts);
  });

  // 007 FR-010, A-6 (spec change): the width is in points, so the stroke is width × output scale (3 here).
  it('box: radius 10, shadow (-5, 5) 60 % black, colour and width from settings (Transparent passed through)', () => {
    const c = composeShare(liveSnapshot({ style: { boxColor: '#00000000', boxWidthPt: 7, textColor: '#FF0000', fontScale: 1 } }), FAKE_METRICS);
    expect(c.box).toMatchObject({ radius: 10, color: '#00000000', strokeWidth: 21, shadow: { dx: -5, dy: 5, color: 'rgba(0,0,0,0.6)' } });
  });

  it('box: still box × (output / frameSize)', () => {
    const snapshot = stillSnapshot({ box: { left: 108, top: 192, right: 216, bottom: 384 }, frameSize: { width: 1080, height: 1920 } });
    expect(composeShare(snapshot, FAKE_METRICS).box?.rect).toEqual({ left: 108, top: 192, right: 216, bottom: 384 });
    const half = stillSnapshot({ pixelRatio: 1.5, box: { left: 108, top: 192, right: 216, bottom: 384 }, frameSize: { width: 1080, height: 1920 } });
    expect(composeShare(half, FAKE_METRICS).box?.rect).toEqual({ left: 54, top: 96, right: 108, bottom: 192 });
  });

  it('box: radius and shadow scale only when capped; the stroke (points, 007 A-6) by the output scale', () => {
    const capped = composeShare(liveSnapshot({ viewSize: { width: 1000, height: 2000 }, pixelRatio: 3 }), FAKE_METRICS);
    const k = SHARE_MAX_SIDE / 6000;
    expect(capped.box?.strokeWidth).toBeCloseTo(5 * 3 * k);
    const uncapped = composeShare(liveSnapshot({ viewSize: { width: 360, height: 640 }, pixelRatio: 2 }), FAKE_METRICS);
    expect(uncapped.box?.strokeWidth).toBe(10);
    expect(uncapped.box?.radius).toBe(10);
    expect(capped.box?.radius).toBeCloseTo(10 * k);
    expect(capped.box?.shadow.dx).toBeCloseTo(-5 * k);
  });
});

describe('composeShare: text (FR-012 to FR-015)', () => {
  it('header: size = result size, native position and pitch, one italic FaceBreak run on the last header line', () => {
    const c = composeShare(liveSnapshot({ classifierName: 'Physical Features' }), FAKE_METRICS);
    const result = c.texts.filter((t) => t.role === 'result');
    const header = c.texts.filter((t) => t.role === 'header' || t.role === 'logo');
    const size = result[0]!.size;
    expect(size).toBe(RESULT_FONT_SIZE * 3);
    expect(header.every((t) => t.size === size)).toBe(true);
    expect(header[0]).toMatchObject({ x: 0.5 * size, baseline: 1.25 * size, color: '#FFFFFF', weight: 'regular', shadow: null, italic: false, align: 'left' });
    const baselines = [...new Set(header.map((t) => t.baseline))];
    baselines.forEach((b, i) => expect(b).toBeCloseTo(1.25 * size + i * 1.5 * size));
    const italic = c.texts.filter((t) => t.italic);
    expect(italic).toHaveLength(1);
    expect(italic[0]).toMatchObject({ text: 'FaceBreak', role: 'logo', weight: 'regular' });
    expect(italic[0]?.baseline).toBe(Math.max(...baselines));
    expect(headerOf(c)).toBe(headerText('{classifier} prediction brought to you by {logo}', 'Physical Features'));
    // The band ends half a size under the last header baseline.
    expect(c.bands[0]?.rect.bottom).toBeCloseTo(Math.max(...baselines) + 0.5 * size);
  });

  it('result: semibold in the user colour with the (-2, 2) dp radius 3 dp shadow, lines as displayed', () => {
    const lines = ['Hair style: long wavy', 'Second line'];
    const c = composeShare(liveSnapshot({ lines, style: { boxColor: '#00FF00', boxWidthPt: 5, textColor: '#123456', fontScale: 1 } }), FAKE_METRICS);
    const result = c.texts.filter((t) => t.role === 'result');
    expect(result.every((t) => t.weight === 'semibold' && t.color === '#123456' && !t.italic)).toBe(true);
    expect(result[0]?.shadow).toEqual({ dx: -6, dy: 6, radius: 9, color: '#000000' });
    expect(result[0]).toMatchObject({ x: 12 * 3, align: 'left' });
    expect(resultLines(c)).toEqual(lines);
    // Every run is 'regular' or 'semibold' only.
    expect(c.texts.every((t) => t.weight === 'regular' || t.weight === 'semibold')).toBe(true);
  });

  it('result: a long line wraps with continuation lines indented by one font size (002 FR-024)', () => {
    const line = 'Physical features: thick eyebrows, high cheekbones, strong jaw, full lips';
    const c = composeShare(liveSnapshot({ viewSize: { width: 320, height: 640 }, pixelRatio: 1, lines: [line] }), FAKE_METRICS);
    const result = c.texts.filter((t) => t.role === 'result');
    expect(result.length).toBeGreaterThan(1);
    const size = result[0]!.size;
    expect(result.slice(1).every((t) => t.x === 12 + size)).toBe(true);
    expect(resultLines(c)).toEqual([line]);
  });

  it('disclaimer: 0.75 × the result size, white, no shadow, one group per framing key in order (FR-014, A-22)', () => {
    const framing = framingLines('ancestry', 1).map((key) => ({ key, text: EN(key) }));
    expect(framing.map((f) => f.text)).toEqual([ENTERTAINMENT, ANCESTRY_LINE]);
    const c = composeShare(liveSnapshot({ classifierId: 'ancestry', classifierName: 'Ancestry', framing, viewSize: { width: 1200, height: 800 }, pixelRatio: 1 }), FAKE_METRICS);
    const disclaimer = c.texts.filter((t) => t.role === 'disclaimer');
    const result = c.texts.filter((t) => t.role === 'result');
    expect(disclaimer.every((t) => t.size === 0.75 * result[0]!.size && t.color === '#FFFFFF' && t.shadow === null)).toBe(true);
    expect(disclaimer.map((t) => t.group)).toEqual([0, 1]);
    expect(disclaimer.map((t) => t.text)).toEqual([ENTERTAINMENT, ANCESTRY_LINE]);
    expect(disclaimer[1]!.baseline).toBeGreaterThan(disclaimer[0]!.baseline);
  });

  it('RTL: runs right-aligned at the right inset, the logo at the logical end of the last header line', () => {
    const snapshot = liveSnapshot({
      direction: 'rtl',
      headerTemplate: 'توقع {classifier} مقدم لكم من {logo}',
      classifierName: 'العمر',
      lines: ['العمر الظاهر: ٣٥'],
    });
    const c = composeShare(snapshot, FAKE_METRICS);
    const size = c.texts.find((t) => t.role === 'result')!.size;
    expect(c.texts.every((t) => t.align === 'right')).toBe(true);
    expect(c.texts.find((t) => t.role === 'result')?.x).toBe(c.width - 12 * 3);
    const header = c.texts.filter((t) => t.role === 'header' || t.role === 'logo');
    expect(header[0]?.x).toBe(c.width - 0.5 * size);
    const logo = header.at(-1)!;
    expect(logo).toMatchObject({ role: 'logo', text: 'FaceBreak', italic: true });
    const lastLine = header.filter((t) => t.baseline === logo.baseline);
    // Visually left of the rest of its line.
    for (const run of lastLine.filter((t) => t !== logo)) expect(runBox(logo).right).toBeLessThanOrEqual(runBox(run).left + 1e-6);
    expectFr016(c);
  });
});

// 008 FR-017, FR-018: the real ar-EG table's header and age line (Arabic-Indic digits in ar-EG, research A-30).
describe('composeShare: generated Arabic tables (008 T058)', () => {
  it('right-aligns every run and keeps the logo as one italic run', () => {
    const arEG = localizationFor('ar-EG');
    const line = arEG.messages('result.age.single', { age: 35 });
    expect(line).toContain('\u0663\u0665');
    const c = composeShare(liveSnapshot({ direction: arEG.direction, headerTemplate: arEG.messages('share.header'), classifierName: arEG.messages('classifier.age'), lines: [line] }), FAKE_METRICS);
    expect(c.texts.every((t) => t.align === 'right')).toBe(true);
    expect(c.texts.filter((t) => t.role === 'logo')).toEqual([expect.objectContaining({ text: 'FaceBreak', italic: true })]);
    expectFr016(c);
  });
});

describe('composeShare: invalid input', () => {
  it.each<[string, ShareSnapshot]>([
    ['zero-size view', liveSnapshot({ viewSize: { width: 0, height: 640 } })],
    ['empty lines', liveSnapshot({ lines: [] })],
    ['NaN pixel ratio', liveSnapshot({ pixelRatio: Number.NaN })],
    ['NaN box', liveSnapshot({ box: { left: Number.NaN, top: 0, right: 1, bottom: 1 } })],
    ['empty frame', liveSnapshot({ frame: frame(0, 0) })],
  ])('throws ShareLayoutError for %s', (_name, snapshot) => {
    expect(() => composeShare(snapshot, FAKE_METRICS)).toThrow(ShareLayoutError);
  });
});

// FR-016 for every classifier's longest result, from 003's display goldens.
const displayDir = join(__dirname, '..', '..', '..', '..', 'golden', 'display');

function longestResults(): { classifier: string; lines: string[] }[] {
  return readdirSync(displayDir)
    .filter((f) => f.endsWith('.json') && f !== 'cases.json')
    .map((f) => {
      const file = JSON.parse(readFileSync(join(displayDir, f), 'utf8')) as { classifier: string; outputs: { nativeLines: string[] }[] };
      const score = (lines: string[]) => lines.length * 1000 + lines.join('').length;
      const lines = file.outputs.map((o) => o.nativeLines).reduce((best, l) => (score(l) > score(best) ? l : best), [] as string[]);
      return { classifier: file.classifier, lines };
    });
}

const VIEWS = [
  { name: '320x320 dp @1x', viewSize: { width: 320, height: 320 }, pixelRatio: 1 },
  { name: '360x640 @3x', viewSize: { width: 360, height: 640 }, pixelRatio: 3 },
  { name: 'landscape 640x360 @2x', viewSize: { width: 640, height: 360 }, pixelRatio: 2 },
];

describe('FR-016: every classifier\'s longest result fits, in bounds and without overlap', () => {
  const cases = longestResults();

  it('reads every classifier', () => {
    expect(cases.map((c) => c.classifier).sort()).toEqual(CATALOGUE.map((c) => c.id).sort());
    expect(cases.every((c) => c.lines.length > 0)).toBe(true);
  });

  for (const { classifier, lines } of cases) {
    for (const view of VIEWS) {
      for (const fontScale of [1, 1.5]) {
        it(`${classifier} on ${view.name} at fontScale ${fontScale}`, () => {
          const definition = CATALOGUE.find((c) => c.id === classifier)!;
          const framing = framingLines(classifier, lines.length).map((key) => ({ key, text: EN(key) }));
          for (const snapshot of [
            liveSnapshot({ ...view, classifierId: classifier, classifierName: classifierName(definition, EN), lines, framing, style: { boxColor: '#00FF00', boxWidthPt: 5, textColor: '#FFFFFF', fontScale } }),
            stillSnapshot({ ...view, classifierId: classifier, classifierName: classifierName(definition, EN), lines, framing, style: { boxColor: '#00FF00', boxWidthPt: 5, textColor: '#FFFFFF', fontScale } }),
          ]) {
            const c = composeShare(snapshot, FAKE_METRICS);
            expectFr016(c);
            expect(resultLines(c)).toEqual(lines);
            expect(c.texts.filter((t) => t.role === 'disclaimer').map((t) => t.group)).toEqual(expect.arrayContaining(framing.map((_f, i) => i)));
            // Every line fits its available width with the safety margin.
            for (const run of c.texts) expect(width(run) * WRAP_SAFETY).toBeLessThanOrEqual(c.width + 1e-6);
          }
        });
      }
    }
  }

  it('uses the small result size when the lines do not fit at 22 dp (002 A-9)', () => {
    const lines = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const c = composeShare(liveSnapshot({ lines, viewSize: { width: 360, height: 640 }, pixelRatio: 1 }), FAKE_METRICS);
    expect(c.texts.find((t) => t.role === 'result')?.size).toBe(RESULT_FONT_SIZE_SMALL);
  });
});
