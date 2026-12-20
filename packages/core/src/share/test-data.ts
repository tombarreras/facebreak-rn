// Test support for the share core's tests: deterministic metrics and snapshots. Not exported from
// the barrel; imported only by *.test.ts.
import type { Frame } from '../frames/frame-source.ts';
import type { TextMetrics } from './text-layout.ts';
import type { LiveShareSnapshot, ShareSnapshotBase, StillShareSnapshot } from './snapshot.ts';

/** 0.55 × size × length (code points), the same for every style. */
export const FAKE_METRICS: TextMetrics = {
  width: (text, _weight, _italic, sizePx) => 0.55 * sizePx * Array.from(text).length,
};

export const ENTERTAINMENT = 'Just for fun! FaceBreak is astonishingly confident and not remotely scientific.';
export const ANCESTRY_LINE = 'A guess from a face, not a DNA test.';

export function frame(width = 480, height = 360, sequence = 7): Frame {
  return { width, height, data: new Uint8Array(width * height * 4), sequence, timestampMs: sequence * 66, sourceId: 'test' };
}

export function baseSnapshot(overrides: Partial<ShareSnapshotBase> = {}): ShareSnapshotBase {
  return {
    viewSize: { width: 360, height: 640 },
    pixelRatio: 3,
    classifierId: 'age',
    classifierName: 'Age',
    lines: ['Apparent age: 35'],
    framing: [{ key: 'framing.entertainment', text: ENTERTAINMENT }],
    headerTemplate: '{classifier} prediction brought to you by {logo}',
    style: { boxColor: '#00FF00', boxWidthPt: 5, textColor: '#FFFFFF', fontScale: 1 },
    direction: 'ltr',
    ...overrides,
  };
}

export function liveSnapshot(overrides: Partial<LiveShareSnapshot> = {}): LiveShareSnapshot {
  return { ...baseSnapshot(overrides), source: 'live', frame: frame(), box: { left: 200, top: 100, right: 300, bottom: 250 }, mirrored: false, ...overrides };
}

export function stillSnapshot(overrides: Partial<StillShareSnapshot> = {}): StillShareSnapshot {
  return {
    ...baseSnapshot(overrides),
    source: 'still',
    image: { path: 'file:///cache/still/1.jpg', width: 600, height: 800 },
    viewport: { zoom: 1, panX: 0, panY: 0 },
    box: { left: 100, top: 100, right: 200, bottom: 220 },
    frameSize: { width: 1080, height: 1920 },
    ...overrides,
  };
}
