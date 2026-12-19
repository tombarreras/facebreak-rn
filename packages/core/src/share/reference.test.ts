// The share reference cases and their comparison (005 spec Verification, SC-003; research §12, A-16,
// A-18; data-model.md § Reference cases; tasks T071).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from '@jest/globals';

import type { Rect } from '../geometry/face-box-expander.ts';
import type { RgbaImage } from '../image/rgba.ts';
import type { ShareComposition, TextRun } from './compose.ts';
import { composeShare, LINE_ASCENT, LINE_DESCENT, MIN_FIT_TEXT_PX } from './compose.ts';
import {
  bytesToBase64,
  compareReference,
  jpegMetadata,
  parseShareReferenceResults,
  liveReferenceSnapshot,
  REFERENCE_MAX_DIFFERENT,
  REFERENCE_PIXEL_TOLERANCE,
  RTL_TEST_STRINGS,
  SHARE_REFERENCE_CASES,
  stillReferenceSnapshot,
} from './reference.ts';
import type { ShareReferenceCase } from './reference.ts';
import { SHARE_LOGO } from './header.ts';
import type { ShareSnapshot } from './snapshot.ts';
import { FAKE_METRICS, frame } from './test-data.ts';

const synthetic = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', '..', 'fixtures', 'synthetic', 'synthetic.json'), 'utf8')) as {
  fixtures: { id: string }[];
  stills?: { id: string }[];
};
const SYNTHETIC_IDS = new Set([...synthetic.fixtures, ...(synthetic.stills ?? [])].map((f) => f.id));

/** The snapshot as the device builds it: a 64 x 64 synthetic photo. */
function snapshotOf(c: ShareReferenceCase): ShareSnapshot {
  return c.snapshot.source === 'live'
    ? liveReferenceSnapshot(c.snapshot, frame(64, 64, 0))
    : stillReferenceSnapshot(c.snapshot, { path: `file:///cache/share-reference/${c.id}.jpg`, width: 64, height: 64 });
}

const width = (run: TextRun) => FAKE_METRICS.width(run.text, run.weight, run.italic, run.size);
function runBox(run: TextRun): Rect {
  const w = width(run);
  const left = run.align === 'left' ? run.x : run.x - w;
  return { left, right: left + w, top: run.baseline - LINE_ASCENT * run.size, bottom: run.baseline + LINE_DESCENT * run.size };
}
const inside = (r: Rect, c: ShareComposition) => r.left >= -1e-6 && r.top >= -1e-6 && r.right <= c.width + 1e-6 && r.bottom <= c.height + 1e-6;
const overlaps = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

function expectFr016(c: ShareComposition) {
  for (const run of c.texts) expect(inside(runBox(run), c)).toBe(true);
  for (const band of c.bands) expect(inside(band.rect, c)).toBe(true);
  const results = c.texts.filter((t) => t.role === 'result').map(runBox);
  const [header, disclaimer] = c.bands;
  for (const r of results) {
    expect(header && overlaps(header.rect, r)).toBe(false);
    expect(disclaimer && overlaps(disclaimer.rect, r)).toBe(false);
  }
  expect(header && disclaimer && overlaps(header.rect, disclaimer.rect)).toBe(false);
  for (const run of c.texts) expect(run.size).toBeGreaterThanOrEqual(MIN_FIT_TEXT_PX - 1e-9);
}

describe('SHARE_REFERENCE_CASES (research §12)', () => {
  it('has exactly the six cases, in order', () => {
    expect(SHARE_REFERENCE_CASES.map((c) => c.id)).toEqual(['still-fit', 'still-zoom-pan', 'live-front-mirrored', 'long-result', 'ancestry', 'rtl']);
  });

  it.each(SHARE_REFERENCE_CASES.map((c) => [c.id, c] as const))('%s uses a committed synthetic photo (A-18)', (_id, c) => {
    expect(c.photo.fixtureId.startsWith('synthetic/') || c.photo.fixtureId.startsWith('still/')).toBe(true);
    expect(SYNTHETIC_IDS.has(c.photo.fixtureId)).toBe(true);
  });

  it.each(SHARE_REFERENCE_CASES.map((c) => [c.id, c] as const))('%s composes without error and satisfies FR-016', (_id, c) => {
    const composition = composeShare(snapshotOf(c), FAKE_METRICS);
    expect(composition.width).toBeGreaterThan(0);
    expectFr016(composition);
    expect(composition.texts.filter((t) => t.role === 'result').length).toBeGreaterThanOrEqual(c.snapshot.lines.filter((l) => l !== '').length);
  });

  it('still-zoom-pan shows the grey fill on two sides: the photo starts right of and below the top-left corner', () => {
    const c = SHARE_REFERENCE_CASES.find((x) => x.id === 'still-zoom-pan');
    if (!c) throw new Error('missing');
    const composition = composeShare(snapshotOf(c), FAKE_METRICS);
    expect(composition.photo.kind).toBe('working-copy');
    if (composition.photo.kind !== 'working-copy') return;
    expect(composition.photo.dest?.left).toBeGreaterThan(0);
    expect(composition.photo.dest?.top).toBeGreaterThan(0);
  });

  it('live-front-mirrored mirrors the photo and the box, never the text', () => {
    const c = SHARE_REFERENCE_CASES.find((x) => x.id === 'live-front-mirrored');
    if (!c || c.snapshot.source !== 'live') throw new Error('missing');
    expect(c.snapshot.mirrored).toBe(true);
    const composition = composeShare(snapshotOf(c), FAKE_METRICS);
    expect(composition.photo).toMatchObject({ kind: 'frame', mirrored: true });
    // The box is near the frame's left edge, so mirrored it is in the right half.
    expect(composition.box?.rect.left).toBeGreaterThan(composition.width / 2);
    for (const run of composition.texts) expect(run.align).toBe('left');
  });

  it('long-result is a 5-line Face Shape result at fontScale 1.5 on a narrow view; ancestry has two disclaimer lines', () => {
    const long = SHARE_REFERENCE_CASES.find((x) => x.id === 'long-result');
    expect(long?.snapshot.classifierId).toBe('face-shape');
    expect(long?.snapshot.style.fontScale).toBe(1.5);
    expect(long?.snapshot.viewSize.width).toBeLessThan(long?.snapshot.viewSize.height ?? 0);
    expect(long?.snapshot.lines.length).toBeGreaterThanOrEqual(5);
    const ancestry = SHARE_REFERENCE_CASES.find((x) => x.id === 'ancestry');
    expect(ancestry?.snapshot.framing.map((f) => f.key)).toEqual(['framing.entertainment', 'framing.ancestry']);
  });

  it('rtl: test-only Arabic strings, right-aligned header and result, italic Latin FaceBreak at the logical end of the last header line (A-16)', () => {
    const c = SHARE_REFERENCE_CASES.find((x) => x.id === 'rtl');
    if (!c) throw new Error('missing');
    expect(c.snapshot.direction).toBe('rtl');
    expect(c.snapshot.headerTemplate).toBe(RTL_TEST_STRINGS.headerTemplate);
    expect(c.snapshot.headerTemplate.endsWith('{logo}')).toBe(true);
    expect(c.snapshot.classifierName).toBe(RTL_TEST_STRINGS.classifierName);
    expect(c.snapshot.lines).toEqual(RTL_TEST_STRINGS.lines);
    const composition = composeShare(snapshotOf(c), FAKE_METRICS);
    const header = composition.texts.filter((t) => t.role === 'header' || t.role === 'logo');
    const results = composition.texts.filter((t) => t.role === 'result');
    for (const run of [...header, ...results]) expect(run.align).toBe('right');
    const logo = composition.texts.filter((t) => t.role === 'logo');
    expect(logo).toHaveLength(1);
    expect(logo[0]).toMatchObject({ text: SHARE_LOGO, italic: true });
    const lastBaseline = Math.max(...header.map((t) => t.baseline));
    expect(logo[0]?.baseline).toBe(lastBaseline);
    // Logical end: last in reading order, and leftmost on its (right-to-left) line.
    expect(header.at(-1)).toBe(logo[0]);
    const lastLine = header.filter((t) => t.baseline === lastBaseline);
    expect(Math.min(...lastLine.map((t) => t.x))).toBe(logo[0]?.x);
  });
});

describe('compareReference (research §12)', () => {
  const image = (w: number, h: number, value = 100): RgbaImage => ({ width: w, height: h, data: new Uint8Array(w * h * 4).fill(value) });
  /** `count` pixels changed by `by` in one channel. */
  function changed(base: RgbaImage, count: number, by: number): RgbaImage {
    const data = base.data.slice();
    for (let p = 0; p < count; p += 1) data[p * 4 + 1] = (data[p * 4 + 1] ?? 0) + by;
    return { ...base, data };
  }

  it('uses a tolerance of 24 per channel and at most 1 % of pixels', () => {
    expect(REFERENCE_PIXEL_TOLERANCE).toBe(24);
    expect(REFERENCE_MAX_DIFFERENT).toBe(0.01);
  });

  it('fails on different dimensions', () => {
    const r = compareReference(image(10, 10), image(10, 11));
    expect(r.pass).toBe(false);
    expect(r.reason).toMatch(/10x10, expected 10x11/);
  });

  it('passes identical images', () => {
    expect(compareReference(image(10, 10), image(10, 10))).toEqual({ pass: true, differentRatio: 0 });
  });

  it('treats a difference of exactly 24 as equal, and 25 as different', () => {
    const base = image(10, 10);
    expect(compareReference(changed(base, 100, 24), base)).toEqual({ pass: true, differentRatio: 0 });
    expect(compareReference(changed(base, 100, 25), base).differentRatio).toBe(1);
  });

  it('passes at exactly 1 % of pixels differing by more than 24, and fails just above', () => {
    const base = image(100, 100);
    const atLimit = compareReference(changed(base, 100, 30), base);
    expect(atLimit).toEqual({ pass: true, differentRatio: 0.01 });
    const above = compareReference(changed(base, 101, 30), base);
    expect(above.pass).toBe(false);
    expect(above.differentRatio).toBeCloseTo(0.0101, 6);
    expect(above.reason).toMatch(/1\.01 % of pixels differ by more than 24/);
  });

  it('counts a pixel once whatever number of its channels differ', () => {
    const base = image(10, 10);
    const data = base.data.slice();
    data[0] = 200;
    data[1] = 200;
    data[2] = 200;
    expect(compareReference({ ...base, data }, base).differentRatio).toBe(0.01);
  });
});

describe('parseShareReferenceResults', () => {
  const valid = {
    version: 1,
    kind: 'share-reference',
    platform: 'android',
    appVariant: 'test',
    startedAt: 'a',
    finishedAt: 'b',
    error: null,
    results: [{ caseId: 'still-fit', width: 720, height: 1280, jpegBase64: '/9j/', exif: false }],
  };

  it('accepts the device format', () => {
    expect(parseShareReferenceResults(valid)).toEqual(valid);
  });

  it.each([
    [{ ...valid, kind: 'still-orientation' }, /kind/],
    [{ ...valid, platform: 'web' }, /platform/],
    [{ ...valid, results: [{ ...valid.results[0], caseId: 'other' }] }, /results\[0\]/],
    [{ ...valid, results: [{ ...valid.results[0], exif: 'no' }] }, /results\[0\]/],
    [{ ...valid, error: 3 }, /error/],
  ])('rejects %#', (value, message) => {
    expect(() => parseShareReferenceResults(value)).toThrow(message);
  });
});

describe('jpegMetadata (FR-017)', () => {
  const segment = (marker: number, payload: string) => {
    const body = new TextEncoder().encode(payload);
    return [0xff, marker, ((body.length + 2) >> 8) & 0xff, (body.length + 2) & 0xff, ...body];
  };
  const jpeg = (...segments: number[][]) => new Uint8Array([0xff, 0xd8, ...segments.flat(), 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);

  it('finds no metadata in a JFIF-only JPEG', () => {
    expect(jpegMetadata(jpeg(segment(0xe0, 'JFIF\0\u0001\u0001')))).toEqual({ exif: false, xmp: false });
  });

  it('finds EXIF and XMP APP1 segments', () => {
    expect(jpegMetadata(jpeg(segment(0xe1, 'Exif\0\0MM')))).toEqual({ exif: true, xmp: false });
    expect(jpegMetadata(jpeg(segment(0xe1, 'http://ns.adobe.com/xap/1.0/\0<x/>')))).toEqual({ exif: false, xmp: true });
  });

  it('ignores "Exif" inside the image data after SOS', () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, ...new TextEncoder().encode('Exif\0'), 0xff, 0xd9]);
    expect(jpegMetadata(bytes)).toEqual({ exif: false, xmp: false });
  });

  it('rejects a file that is not a JPEG', () => {
    expect(() => jpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow(/not a JPEG/);
  });
});

describe('bytesToBase64', () => {
  it('matches standard base64 with padding', () => {
    for (const text of ['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar']) {
      expect(bytesToBase64(new TextEncoder().encode(text))).toBe(Buffer.from(text).toString('base64'));
    }
    const bytes = new Uint8Array(256).map((_, i) => i);
    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });
});
