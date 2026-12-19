// Rendered share reference images (005 spec Verification, SC-003; research §12, A-16, A-18;
// data-model.md § Reference cases). Each case is a fixed snapshot on a committed synthetic photo, so
// the device composes it with the real share module and the host compares the JPEG with
// golden/references/share/<platform>/<case>.png: same size, at most 1 % of pixels with any channel
// differing by more than 24.
import { CATALOGUE } from '../classifiers/catalogue.ts';
import { classifierName, findClassifier } from '../classifiers/definition.ts';
import { framingLines } from '../classifiers/framing.ts';
import type { Frame } from '../frames/frame-source.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import { EN } from '../i18n/en.ts';
import type { Messages } from '../i18n/messages.ts';
import type { RgbaImage } from '../image/rgba.ts';
import { DEFAULT_LIVE_SETTINGS } from '../live/settings.ts';
import type { Size } from '../live/mapping.ts';
import type { Viewport } from '../still/viewport.ts';
import type { LiveShareSnapshot, ShareDirection, ShareSnapshotBase, StillShareSnapshot } from './snapshot.ts';

/** Per channel: a difference of exactly this much is still equal. */
export const REFERENCE_PIXEL_TOLERANCE = 24;
/** At most this fraction of pixels may differ (by more than the tolerance). */
export const REFERENCE_MAX_DIFFERENT = 0.01;

export type ShareReferenceCaseId = 'still-fit' | 'still-zoom-pan' | 'live-front-mirrored' | 'long-result' | 'ancestry' | 'rtl';

export type LiveReferenceSnapshot = Omit<LiveShareSnapshot, 'frame'>;
export type StillReferenceSnapshot = Omit<StillShareSnapshot, 'image'>;

export interface ShareReferenceCase {
  readonly id: ShareReferenceCaseId;
  /** A committed synthetic fixture (A-18): the live frame, or the still image prepared as 004's working copy. */
  readonly photo: { readonly fixtureId: string };
  /** Everything but the photo, which the device fills in with the decoded fixture. */
  readonly snapshot: LiveReferenceSnapshot | StillReferenceSnapshot;
}

/**
 * Test-only right-to-left strings for the `rtl` case (A-16): test data, never shown to users and not
 * product translations (008 owns those). "{classifier} prediction brought to you by {logo}", "Age",
 * "Apparent age: 35", and the entertainment disclaimer, in Arabic.
 */
export const RTL_TEST_STRINGS = {
  headerTemplate: 'توقع {classifier} مقدم من {logo}',
  classifierName: 'العمر',
  lines: ['العمر الظاهر: ٣٥'],
  entertainment: 'للتسلية فقط! FaceBreak واثق بشكل مذهل وليس علميًا على الإطلاق.',
} as const;

const PHONE: Size = { width: 360, height: 640 };
const PIXEL_RATIO = 2;
const style = (fontScale = DEFAULT_LIVE_SETTINGS.fontScale) => ({
  boxColor: DEFAULT_LIVE_SETTINGS.boxColor,
  boxWidthPx: DEFAULT_LIVE_SETTINGS.boxWidthPx,
  textColor: DEFAULT_LIVE_SETTINGS.textColor,
  fontScale,
});

function base(classifierId: string, lines: readonly string[], options: { viewSize?: Size; fontScale?: number; direction?: ShareDirection; messages?: Messages } = {}): ShareSnapshotBase {
  const classifier = findClassifier(CATALOGUE, classifierId);
  if (!classifier) throw new Error(`no classifier ${classifierId}`);
  const messages = options.messages ?? EN;
  return {
    viewSize: options.viewSize ?? PHONE,
    pixelRatio: PIXEL_RATIO,
    classifierId,
    classifierName: classifierName(classifier, messages),
    lines,
    framing: framingLines(classifierId, lines.length).map((key) => ({ key, text: messages(key) })),
    headerTemplate: messages('share.header'),
    style: style(options.fontScale),
    direction: options.direction ?? 'ltr',
  };
}

/** The still frame (device px) of a view: the classified frame is the view at its pixel ratio (004 renderPlan). */
const frameOf = (view: Size): Size => ({ width: view.width * PIXEL_RATIO, height: view.height * PIXEL_RATIO });

const FIT: Viewport = { zoom: 1, panX: 0, panY: 0 };

function still(id: ShareReferenceCaseId, fixtureId: string, b: ShareSnapshotBase, viewport: Viewport, box: Rect): ShareReferenceCase {
  return { id, photo: { fixtureId }, snapshot: { ...b, source: 'still', viewport, box, frameSize: frameOf(b.viewSize) } };
}

const rtlBase: ShareSnapshotBase = {
  ...base('age', RTL_TEST_STRINGS.lines, { direction: 'rtl' }),
  classifierName: RTL_TEST_STRINGS.classifierName,
  headerTemplate: RTL_TEST_STRINGS.headerTemplate,
  framing: [{ key: 'framing.entertainment', text: RTL_TEST_STRINGS.entertainment }],
};

/** The six reference cases (research §12), in order. */
export const SHARE_REFERENCE_CASES: readonly ShareReferenceCase[] = [
  // The working copy at fit: the checkerboard fills the width, grey above and below.
  still('still-fit', 'synthetic/checkerboard', base('age', ['Apparent age: 35']), FIT, { left: 260, top: 520, right: 460, bottom: 760 }),
  // Zoomed in and panned right and down, so the grey fill shows on the left and at the top.
  still('still-zoom-pan', 'synthetic/gradient', base('age', ['Apparent age: 35']), { zoom: 2, panX: 220, panY: 380 }, { left: 300, top: 600, right: 520, bottom: 860 }),
  {
    id: 'live-front-mirrored',
    photo: { fixtureId: 'synthetic/gradient' },
    // An asymmetric box near the frame's left edge: mirrored, it is drawn near the right edge.
    snapshot: { ...base('age', ['Apparent age: 35']), source: 'live', box: { left: 6, top: 10, right: 26, bottom: 36 }, mirrored: true },
  },
  // Face Shape's longest English result (003 display goldens) at fontScale 1.5 on a narrow view.
  still(
    'long-result',
    'synthetic/checkerboard',
    base('face-shape', ['Very Strong Oval (46%)', 'Strong Square (38%)', 'Slightly: Oblong(16%)', '', 'Very Unlike: Diamond, Heart, Pear, Round (0%/0%/0%/0%)'], {
      viewSize: { width: 240, height: 640 },
      fontScale: 1.5,
    }),
    FIT,
    { left: 140, top: 500, right: 340, bottom: 760 },
  ),
  // Two disclaimer lines (003 FR-029, FR-030).
  still(
    'ancestry',
    'synthetic/gradient',
    base('ancestry', ['Southern Europe (Spain, Italy, Greece and the Balkans) (54%)', 'North Africa and the Middle East (19%)', 'Japan and Korea (8%)']),
    FIT,
    { left: 260, top: 520, right: 460, bottom: 760 },
  ),
  // Right to left with test-only Arabic strings and the Latin italic logo (A-16).
  still('rtl', 'synthetic/checkerboard', rtlBase, FIT, { left: 260, top: 520, right: 460, bottom: 760 }),
];

/** A live case's full snapshot, with the decoded fixture as its frame. */
export function liveReferenceSnapshot(snapshot: LiveReferenceSnapshot, frame: Frame): LiveShareSnapshot {
  return { ...snapshot, frame };
}

/** A still case's full snapshot, with the fixture's working copy as its image. */
export function stillReferenceSnapshot(snapshot: StillReferenceSnapshot, image: { readonly path: string; readonly width: number; readonly height: number }): StillShareSnapshot {
  return { ...snapshot, image };
}

export interface ReferenceComparison {
  readonly pass: boolean;
  /** Fraction of pixels with any channel differing by more than REFERENCE_PIXEL_TOLERANCE. */
  readonly differentRatio: number;
  readonly reason?: string;
}

/** Same dimensions and at most 1 % of pixels with any channel difference above 24 (research §12). */
export function compareReference(actual: RgbaImage, expected: RgbaImage): ReferenceComparison {
  if (actual.width !== expected.width || actual.height !== expected.height) {
    return { pass: false, differentRatio: 1, reason: `size ${actual.width}x${actual.height}, expected ${expected.width}x${expected.height}` };
  }
  const pixels = actual.width * actual.height;
  if (actual.data.length !== pixels * 4 || expected.data.length !== pixels * 4) {
    return { pass: false, differentRatio: 1, reason: 'RGBA data does not match the image size' };
  }
  let different = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    for (let c = 0; c < 4; c += 1) {
      if (Math.abs((actual.data[i + c] ?? 0) - (expected.data[i + c] ?? 0)) > REFERENCE_PIXEL_TOLERANCE) {
        different += 1;
        break;
      }
    }
  }
  const differentRatio = pixels === 0 ? 0 : different / pixels;
  if (differentRatio > REFERENCE_MAX_DIFFERENT) {
    return { pass: false, differentRatio, reason: `${(differentRatio * 100).toFixed(2)} % of pixels differ by more than ${REFERENCE_PIXEL_TOLERANCE} (limit ${REFERENCE_MAX_DIFFERENT * 100} %)` };
  }
  return { pass: true, differentRatio };
}

// --- device results (golden-results.json, goldenLevel share) -------------------------------------

export interface ShareReferenceEntry {
  readonly caseId: ShareReferenceCaseId;
  readonly width: number;
  readonly height: number;
  /** The shared JPEG exactly as written, base64. */
  readonly jpegBase64: string;
  /** Whether the JPEG carries EXIF (GPS included) or XMP metadata (FR-017: it must not). */
  readonly exif: boolean;
}

export interface ShareReferenceResults {
  readonly version: 1;
  readonly kind: 'share-reference';
  readonly platform: 'android' | 'ios';
  readonly appVariant: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly error: string | null;
  readonly results: readonly ShareReferenceEntry[];
}

const CASE_IDS: ReadonlySet<string> = new Set<ShareReferenceCaseId>(['still-fit', 'still-zoom-pan', 'live-front-mirrored', 'long-result', 'ancestry', 'rtl']);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const positiveInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0;

/** Validates a share-reference golden-results.json; throws with the first problem. */
export function parseShareReferenceResults(value: unknown): ShareReferenceResults {
  if (!isRecord(value)) throw new Error('share-reference results: not an object');
  if (value.version !== 1) throw new Error('share-reference results: version must be 1');
  if (value.kind !== 'share-reference') throw new Error('share-reference results: kind must be share-reference');
  if (value.platform !== 'android' && value.platform !== 'ios') throw new Error('share-reference results: platform must be android or ios');
  for (const key of ['appVariant', 'startedAt', 'finishedAt'] as const) {
    if (typeof value[key] !== 'string') throw new Error(`share-reference results: ${key} must be a string`);
  }
  if (value.error !== null && typeof value.error !== 'string') throw new Error('share-reference results: error must be a string or null');
  if (!Array.isArray(value.results)) throw new Error('share-reference results: results must be an array');
  const results = (value.results as unknown[]).map((entry, index): ShareReferenceEntry => {
    if (
      !isRecord(entry) ||
      typeof entry.caseId !== 'string' ||
      !CASE_IDS.has(entry.caseId) ||
      !positiveInt(entry.width) ||
      !positiveInt(entry.height) ||
      typeof entry.jpegBase64 !== 'string' ||
      typeof entry.exif !== 'boolean'
    ) {
      throw new Error(`share-reference results: results[${index}] needs a known caseId, width, height, jpegBase64 and exif`);
    }
    return { caseId: entry.caseId as ShareReferenceCaseId, width: entry.width, height: entry.height, jpegBase64: entry.jpegBase64, exif: entry.exif };
  });
  return {
    version: 1,
    kind: 'share-reference',
    platform: value.platform,
    appVariant: value.appVariant as string,
    startedAt: value.startedAt as string,
    finishedAt: value.finishedAt as string,
    error: value.error,
    results,
  };
}

export interface JpegMetadata {
  /** An APP1 `Exif` segment (camera, time, GPS, orientation …). */
  readonly exif: boolean;
  /** An APP1 XMP segment. */
  readonly xmp: boolean;
}

const startsWith = (bytes: Uint8Array, at: number, text: string) => {
  for (let i = 0; i < text.length; i += 1) if (bytes[at + i] !== text.charCodeAt(i)) return false;
  return true;
};

/** Scans a JPEG's marker segments up to the image data for EXIF and XMP (FR-017). Throws if it is not a JPEG. */
export function jpegMetadata(bytes: Uint8Array): JpegMetadata {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('not a JPEG (no SOI marker)');
  let exif = false;
  let xmp = false;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) throw new Error(`malformed JPEG: no marker at byte ${at}`);
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // SOS or EOI: the metadata segments come before the image data.
    if (marker === 0xda || marker === 0xd9) break;
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    if (length < 2) throw new Error(`malformed JPEG: segment length ${length} at byte ${at}`);
    if (marker === 0xe1) {
      if (startsWith(bytes, at + 4, 'Exif\0')) exif = true;
      if (startsWith(bytes, at + 4, 'http://ns.adobe.com/xap/1.0/')) xmp = true;
    }
    at += 2 + length;
  }
  return { exif, xmp };
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 with padding (the device has no Buffer). */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += BASE64[(n >> 18) & 63];
    out += BASE64[(n >> 12) & 63];
    out += b === undefined ? '=' : BASE64[(n >> 6) & 63];
    out += c === undefined ? '=' : BASE64[n & 63];
  }
  return out;
}
