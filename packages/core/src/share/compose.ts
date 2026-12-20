// The share image composition (FR-010 to FR-018; data-model.md § Share composition; research §4, §7,
// A-8, A-19 to A-23). Pure: from a snapshot and text metrics to a platform-free ShareComposition
// (photo layer, box, bands, positioned text runs). The native module only draws it in order.
import type { Rect } from '../geometry/face-box-expander.ts';
import type { Size } from '../live/mapping.ts';
import { RESULT_FONT_SIZE, RESULT_FONT_SIZE_SMALL, resultFontSize } from '../live/mapping.ts';
import type { PlanRect } from '../still/viewport.ts';
import { renderPlan, STILL_FILL } from '../still/viewport.ts';
import { headerWords } from './header.ts';
import type { ShareSnapshot } from './snapshot.ts';
import type { FontWeight, TextMetrics, WrappedLine } from './text-layout.ts';
import { fitDisclaimer, wordsOf, wrapWords } from './text-layout.ts';

/** FR-017; native ImageUtils.saveImageToCache's default. */
export const SHARE_JPEG_QUALITY = 100;
/** Longest output side (research A-8). */
export const SHARE_MAX_SIDE = 4096;
export const SHARE_MIME_TYPE = 'image/jpeg';
export const SHARE_UTI = 'public.jpeg';
/** Under the photo (the still fill; also under a live frame). */
export const SHARE_BACKGROUND = STILL_FILL;
/** FR-015: header and disclaimer bands and their text. */
export const BAND_COLOR = 'rgba(0,0,0,0.5)';
export const BAND_TEXT_COLOR = '#FFFFFF';
/** The disclaimer's size relative to the result size (FR-015). */
export const DISCLAIMER_SCALE = 0.75;
/** 002 ResultText's inset (dp). */
export const RESULT_INSET_DP = 12;
/** Native drawClassifierAndLogo: x = 0.5 × size, a line every 1.5 × size, first baseline 1.25 × size. */
export const HEADER_X = 0.5;
export const HEADER_PITCH = 1.5;
export const HEADER_FIRST_BASELINE = 1.25;
/** Result and disclaimer line pitch (002 ResultText lineHeight). */
export const LINE_PITCH = 1.25;
/** Band padding above and below its text block, × size (A-21). */
export const BAND_PADDING = 0.25;
/** A text line's box around its baseline, × size: what FR-016 keeps inside the image and apart. */
export const LINE_ASCENT = 0.95;
export const LINE_DESCENT = 0.25;
/** 002 A-9: box radius and shadow, device px. */
export const BOX_RADIUS_PX = 10;
export const BOX_SHADOW = { dx: -5, dy: 5, color: 'rgba(0,0,0,0.6)' } as const;
/** 002 A-10: result text shadow, dp. */
export const TEXT_SHADOW_DP = { dx: -2, dy: 2, radius: 3, color: '#000000' } as const;
/** A-23: the last-resort scaling never makes a text smaller than this. */
export const MIN_FIT_TEXT_PX = 8;
/** A-23: each last-resort step scales every text size by this. */
const FIT_STEP = 0.95;

export type PhotoLayer =
  | {
      readonly kind: 'frame';
      /** fpx; the RGBA bytes are passed separately. */
      readonly width: number;
      readonly height: number;
      /** Cover fit in opx; may exceed the output. */
      readonly dest: Rect;
      readonly mirrored: boolean;
    }
  | {
      readonly kind: 'working-copy';
      readonly path: string;
      /** 004 renderPlan at SHARE_MAX_SIDE; null when no image pixel is visible. */
      readonly source: PlanRect | null;
      readonly dest: PlanRect | null;
    };

export interface BoxLayer {
  /** opx. */
  readonly rect: Rect;
  readonly radius: number;
  readonly color: string;
  readonly strokeWidth: number;
  readonly shadow: { readonly dx: number; readonly dy: number; readonly color: string };
}

export interface BandLayer {
  readonly rect: Rect;
  readonly color: string;
}

export type TextRole = 'result' | 'header' | 'logo' | 'disclaimer';

export interface TextRun {
  readonly role: TextRole;
  readonly text: string;
  /** opx: the start edge for 'left', the end edge for 'right'. */
  readonly x: number;
  readonly baseline: number;
  readonly size: number;
  readonly color: string;
  readonly weight: FontWeight;
  /** True only for the logo. */
  readonly italic: boolean;
  readonly align: 'left' | 'right';
  readonly shadow: { readonly dx: number; readonly dy: number; readonly radius: number; readonly color: string } | null;
  /** The source text this run belongs to: the result line or framing line index; 0 for the header. */
  readonly group: number;
}

export interface ShareComposition {
  readonly width: number;
  readonly height: number;
  readonly background: string;
  readonly photo: PhotoLayer;
  readonly box: BoxLayer | null;
  /** The header band, then the disclaimer band. */
  readonly bands: readonly BandLayer[];
  /** In draw order: result lines, header runs, disclaimer runs. */
  readonly texts: readonly TextRun[];
  readonly quality: typeof SHARE_JPEG_QUALITY;
}

/** Invalid input only (zero-sized view, empty lines, NaN); the adapter maps it to compose-failed. */
export class ShareLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShareLayoutError';
  }
}

export interface ShareOutputSize {
  readonly width: number;
  readonly height: number;
  /** Output px per view point: the pixel ratio, times the cap factor when capped (A-8). */
  readonly scale: number;
}

/** round(viewSize × pixelRatio), scaled uniformly so no side exceeds SHARE_MAX_SIDE (A-8). */
export function shareOutputSize(viewSize: Size, pixelRatio: number): ShareOutputSize {
  const rawW = viewSize.width * pixelRatio;
  const rawH = viewSize.height * pixelRatio;
  const k = Math.min(1, SHARE_MAX_SIDE / Math.max(rawW, rawH));
  return {
    width: Math.max(1, Math.min(SHARE_MAX_SIDE, Math.round(rawW * k))),
    height: Math.max(1, Math.min(SHARE_MAX_SIDE, Math.round(rawH * k))),
    scale: pixelRatio * k,
  };
}

/** Cover fit of a frame into the output: scale and offsets (002 frameRectToView maths, unclipped). */
function coverFit(frame: Size, out: Size): { readonly scale: number; readonly ox: number; readonly oy: number } {
  const scale = Math.max(out.width / frame.width, out.height / frame.height);
  return { scale, ox: (out.width - frame.width * scale) / 2, oy: (out.height - frame.height * scale) / 2 };
}

/** The photo: the live frame with cover fit (flipped by the native drawer when mirrored), or the still working copy re-rendered at output size (research §2, §3). */
export function photoLayer(snapshot: ShareSnapshot, out: Size): PhotoLayer {
  if (snapshot.source === 'live') {
    const { frame } = snapshot;
    const { scale, ox, oy } = coverFit(frame, out);
    return {
      kind: 'frame',
      width: frame.width,
      height: frame.height,
      dest: { left: ox, top: oy, right: ox + frame.width * scale, bottom: oy + frame.height * scale },
      mirrored: snapshot.mirrored,
    };
  }
  const plan = renderPlan(snapshot.image, snapshot.viewSize, snapshot.viewport, snapshot.pixelRatio, SHARE_MAX_SIDE);
  if (!plan || !plan.source || !plan.dest) return { kind: 'working-copy', path: snapshot.image.path, source: null, dest: null };
  // The plan's frame is the output (same rounding); scaled defensively if it ever differs.
  const sx = out.width / plan.frameWidth;
  const sy = out.height / plan.frameHeight;
  const d = plan.dest;
  return {
    kind: 'working-copy',
    path: snapshot.image.path,
    source: plan.source,
    dest: { left: d.left * sx, top: d.top * sy, right: d.right * sx, bottom: d.bottom * sy },
  };
}

/**
 * The face box in output px (FR-011): live by cover fit, mirrored with the front lens; still scaled
 * from the classified frame. Radius and shadow are device px, scaled only by the cap (§7.7); the
 * line width is in points (007 FR-010, A-6), so it is multiplied by the output scale like the view.
 */
export function boxLayer(snapshot: ShareSnapshot, out: Size, capFactor: number): BoxLayer {
  const outputScale = snapshot.pixelRatio * capFactor;
  const { box } = snapshot;
  let rect: Rect;
  if (snapshot.source === 'live') {
    const { scale, ox, oy } = coverFit(snapshot.frame, out);
    let left = box.left * scale + ox;
    let right = box.right * scale + ox;
    if (snapshot.mirrored) [left, right] = [out.width - right, out.width - left];
    rect = { left, top: box.top * scale + oy, right, bottom: box.bottom * scale + oy };
  } else {
    const sx = out.width / snapshot.frameSize.width;
    const sy = out.height / snapshot.frameSize.height;
    rect = { left: box.left * sx, top: box.top * sy, right: box.right * sx, bottom: box.bottom * sy };
  }
  return {
    rect,
    radius: BOX_RADIUS_PX * capFactor,
    color: snapshot.style.boxColor,
    strokeWidth: snapshot.style.boxWidthPt * outputScale,
    shadow: { dx: BOX_SHADOW.dx * capFactor, dy: BOX_SHADOW.dy * capFactor, color: BOX_SHADOW.color },
  };
}

const finite = (...values: number[]): boolean => values.every((v) => Number.isFinite(v));

function validate(snapshot: ShareSnapshot): void {
  const { viewSize, pixelRatio, lines, style, box } = snapshot;
  if (!finite(viewSize.width, viewSize.height, pixelRatio, style.fontScale, style.boxWidthPt, box.left, box.top, box.right, box.bottom)) {
    throw new ShareLayoutError('The snapshot has a non-finite number');
  }
  if (!(viewSize.width > 0) || !(viewSize.height > 0)) throw new ShareLayoutError('The view has no area');
  if (!(pixelRatio > 0) || !(style.fontScale > 0)) throw new ShareLayoutError('The pixel ratio and font scale must be positive');
  if (lines.length === 0) throw new ShareLayoutError('There is no result line to share');
  if (snapshot.source === 'live') {
    const { frame } = snapshot;
    if (!(frame.width > 0) || !(frame.height > 0)) throw new ShareLayoutError('The frame has no area');
  } else {
    if (!(snapshot.frameSize.width > 0) || !(snapshot.frameSize.height > 0)) throw new ShareLayoutError('The classified frame has no area');
    if (!(snapshot.image.width > 0) || !(snapshot.image.height > 0)) throw new ShareLayoutError('The working copy has no area');
  }
}

interface TextLayout {
  readonly texts: TextRun[];
  readonly headerBand: Rect;
  readonly disclaimerBand: Rect | null;
  /** The result block's top (the first result line's ascent). */
  readonly resultTop: number;
  readonly smallestSize: number;
}

interface LayoutInput {
  readonly snapshot: ShareSnapshot;
  readonly metrics: TextMetrics;
  readonly width: number;
  readonly height: number;
  /** opx per dp. */
  readonly s: number;
}

/** Places a wrapped line's segments from its start edge, for the snapshot's direction. */
function placeLine(line: WrappedLine, startX: number, rtl: boolean): { text: string; italic: boolean; x: number }[] {
  return line.segments.map((seg) => ({
    text: seg.text,
    italic: seg.italic,
    x: rtl ? startX - line.indent - seg.offset : startX + line.indent + seg.offset,
  }));
}

function headerBlock({ snapshot, metrics, width }: LayoutInput, size: number) {
  const words = headerWords(snapshot.headerTemplate, snapshot.classifierName).map((w) => ({ text: w.text, italic: w.italic, attached: w.attached }));
  const lines = wrapWords(words, (t, italic) => metrics.width(t, 'regular', italic, size), width - 2 * HEADER_X * size);
  const lastBaseline = HEADER_FIRST_BASELINE * size + (lines.length - 1) * HEADER_PITCH * size;
  return { lines, bottom: lastBaseline + 0.5 * size };
}

function disclaimerBlock({ snapshot, metrics, width, height, s }: LayoutInput, size: number, fitFactor: number) {
  const inset = RESULT_INSET_DP * s;
  const floor = DISCLAIMER_SCALE * RESULT_FONT_SIZE_SMALL * snapshot.style.fontScale * s * fitFactor;
  const fitted = fitDisclaimer(
    snapshot.framing.map((f) => f.text),
    (t, px) => metrics.width(t, 'regular', false, px),
    width - 2 * inset,
    size,
    Math.max(MIN_FIT_TEXT_PX, floor),
  );
  const count = fitted.groups.reduce((n, g) => n + g.length, 0);
  const pitch = LINE_PITCH * fitted.size;
  const lastBaseline = height - inset - LINE_DESCENT * fitted.size;
  const firstBaseline = lastBaseline - (count - 1) * pitch;
  const top = count > 0 ? firstBaseline - LINE_ASCENT * fitted.size - BAND_PADDING * fitted.size : height;
  return { fitted, count, pitch, firstBaseline, top };
}

/** One layout at the fit factor `f` (1 = the on-screen sizes, A-23 scales below 1). */
function layoutTexts(input: LayoutInput, f: number): TextLayout {
  const { snapshot, metrics, width, height, s } = input;
  const rtl = snapshot.direction === 'rtl';
  const fontScale = snapshot.style.fontScale;
  const inset = RESULT_INSET_DP * s;

  // 1. The result size (002 A-9) over the height left by the header and disclaimer (research §7.1),
  // both measured at the regular size: one pass, so the choice cannot oscillate.
  const regularPx = RESULT_FONT_SIZE * fontScale * s * f;
  const availableDp = (disclaimerBlock(input, DISCLAIMER_SCALE * regularPx, f).top - headerBlock(input, regularPx).bottom) / (s * f);
  const resultDp = resultFontSize(snapshot.lines.length, availableDp, fontScale);
  const resultPx = Math.max(MIN_FIT_TEXT_PX, resultDp * s * f);

  const texts: TextRun[] = [];
  // 4. Result lines, stacked upward above the disclaimer band (FR-012, 002 FR-024).
  const disclaimer = disclaimerBlock(input, DISCLAIMER_SCALE * resultPx, f);
  const resultLines: { line: WrappedLine; group: number }[] = [];
  snapshot.lines.forEach((text, group) => {
    const wrapped = wrapWords(
      wordsOf(text).map((w) => ({ text: w, italic: false })),
      (t) => metrics.width(t, 'semibold', false, resultPx),
      width - 2 * inset,
      { indent: resultPx },
    );
    for (const line of wrapped) resultLines.push({ line, group });
  });
  const resultPitch = LINE_PITCH * resultPx;
  const resultLastBaseline = disclaimer.top - BAND_PADDING * resultPx - LINE_DESCENT * resultPx;
  const resultFirstBaseline = resultLastBaseline - (resultLines.length - 1) * resultPitch;
  const textShadow = { dx: TEXT_SHADOW_DP.dx * s, dy: TEXT_SHADOW_DP.dy * s, radius: TEXT_SHADOW_DP.radius * s, color: TEXT_SHADOW_DP.color };
  resultLines.forEach(({ line, group }, i) => {
    for (const seg of placeLine(line, rtl ? width - inset : inset, rtl)) {
      texts.push({
        role: 'result',
        text: seg.text,
        x: seg.x,
        baseline: resultFirstBaseline + i * resultPitch,
        size: resultPx,
        color: snapshot.style.textColor,
        weight: 'semibold',
        italic: false,
        align: rtl ? 'right' : 'left',
        shadow: textShadow,
        group,
      });
    }
  });

  // 2. Header (FR-013): native's position and pitch, the logo italic at its template position.
  const headerPx = resultPx;
  const header = headerBlock(input, headerPx);
  header.lines.forEach((line, i) => {
    for (const seg of placeLine(line, rtl ? width - HEADER_X * headerPx : HEADER_X * headerPx, rtl)) {
      texts.push({
        role: seg.italic ? 'logo' : 'header',
        text: seg.text,
        x: seg.x,
        baseline: HEADER_FIRST_BASELINE * headerPx + i * HEADER_PITCH * headerPx,
        size: headerPx,
        color: BAND_TEXT_COLOR,
        weight: 'regular',
        italic: seg.italic,
        align: rtl ? 'right' : 'left',
        shadow: null,
        group: 0,
      });
    }
  });

  // 3. Disclaimer (FR-014): one group per framing line, bottom-aligned.
  let n = 0;
  disclaimer.fitted.groups.forEach((group, g) => {
    for (const line of group) {
      for (const seg of placeLine(line, rtl ? width - inset : inset, rtl)) {
        texts.push({
          role: 'disclaimer',
          text: seg.text,
          x: seg.x,
          baseline: disclaimer.firstBaseline + n * disclaimer.pitch,
          size: disclaimer.fitted.size,
          color: BAND_TEXT_COLOR,
          weight: 'regular',
          italic: false,
          align: rtl ? 'right' : 'left',
          shadow: null,
          group: g,
        });
      }
      n += 1;
    }
  });

  return {
    texts,
    headerBand: { left: 0, top: 0, right: width, bottom: header.bottom },
    disclaimerBand: disclaimer.count > 0 ? { left: 0, top: disclaimer.top, right: width, bottom: height } : null,
    resultTop: resultFirstBaseline - LINE_ASCENT * resultPx,
    smallestSize: Math.min(resultPx, disclaimer.count > 0 ? disclaimer.fitted.size : resultPx),
  };
}

const fits = (layout: TextLayout): boolean => layout.resultTop >= layout.headerBand.bottom && layout.headerBand.bottom <= (layout.disclaimerBand?.top ?? Infinity);

/** The composition of a share image (research §7). Throws ShareLayoutError only for invalid input. */
export function composeShare(snapshot: ShareSnapshot, metrics: TextMetrics): ShareComposition {
  validate(snapshot);
  const { width, height, scale } = shareOutputSize(snapshot.viewSize, snapshot.pixelRatio);
  const capFactor = scale / snapshot.pixelRatio;
  const out = { width, height };
  const input: LayoutInput = { snapshot, metrics, width, height, s: scale };

  // 5. Fit (FR-016, A-23): every text size scaled by one factor until the blocks no longer overlap,
  // never below MIN_FIT_TEXT_PX.
  let f = 1;
  let layout = layoutTexts(input, f);
  while (!fits(layout) && layout.smallestSize * FIT_STEP >= MIN_FIT_TEXT_PX) {
    f *= FIT_STEP;
    layout = layoutTexts(input, f);
  }
  for (const run of layout.texts) {
    if (!finite(run.x, run.baseline, run.size)) throw new ShareLayoutError('The layout produced a non-finite position');
  }

  return {
    width,
    height,
    background: SHARE_BACKGROUND,
    photo: photoLayer(snapshot, out),
    box: boxLayer(snapshot, out, capFactor),
    bands: [
      { rect: layout.headerBand, color: BAND_COLOR },
      ...(layout.disclaimerBand ? [{ rect: layout.disclaimerBand, color: BAND_COLOR }] : []),
    ],
    texts: layout.texts,
    quality: SHARE_JPEG_QUALITY,
  };
}
