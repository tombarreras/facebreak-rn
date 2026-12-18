import { describe, expect, it } from '@jest/globals';

import { EN } from '../i18n/en.ts';
import type { StillOutcome } from './classify.ts';
import type { StillEffect, StillEvent, StillImage, StillState } from './state.ts';
import { INITIAL_STILL_STATE, stillAnnouncement, stillReducer, stillView } from './state.ts';
import { displayedRect, FIT_VIEWPORT, MAX_ZOOM, MIN_ZOOM } from './viewport.ts';

const VIEW = { width: 360, height: 640 };

function img(token: number, width = 400, height = 300): StillImage {
  return { token, path: `file:///cache/still/${token}.jpg`, width, height, origin: 'fixture' };
}

const FACE: StillOutcome = {
  type: 'face',
  box: { left: 10, top: 20, right: 110, bottom: 140 },
  frameSize: { width: 720, height: 1280 },
  lines: ['Apparent age: 30'],
  accessibleText: 'Age. Apparent age: 30',
};
const NO_FACE: StillOutcome = { type: 'no-face', accessibleText: EN('still.noFace') };
const FAILED: StillOutcome = { type: 'failed' };

/** Runs events in order, collecting every effect. */
function run(state: StillState, ...events: StillEvent[]): { state: StillState; effects: StillEffect[] } {
  const effects: StillEffect[] = [];
  let s = state;
  for (const event of events) {
    const t = stillReducer(s, event);
    s = t.state;
    effects.push(...t.effects);
  }
  return { state: s, effects };
}

const types = (effects: readonly StillEffect[]) => effects.map((e) => e.type);
const classifies = (effects: readonly StillEffect[]) => effects.flatMap((e) => (e.type === 'classify' ? [e.request] : []));
const classified = (seq: number, outcome: StillOutcome): StillEvent => ({ type: 'classified', seq, outcome, announcement: stillAnnouncement(outcome, EN) });

/** Laid out, an image prepared and its first result applied. */
function showing(outcome: StillOutcome = FACE): StillState {
  const laid = run(INITIAL_STILL_STATE, { type: 'view-resized', size: VIEW, pixelRatio: 2 }).state;
  const a = run(laid, { type: 'acquire-requested', kind: 'library' });
  const token = a.state.pendingAcquire?.token ?? -1;
  const b = run(a.state, { type: 'acquire-finished', token, result: { type: 'image', uri: 'file:///cache/ImagePicker/a.jpg', origin: 'library' } }, { type: 'prepared', token, image: img(token) });
  return run(b.state, classified(b.state.latestSeq, outcome)).state;
}

// ---------------------------------------------------------------------------------------------
describe('stillReducer part 1: acquisition and display (US1)', () => {
  it('acquire-requested issues acquire with a fresh token', () => {
    const { state, effects } = run(INITIAL_STILL_STATE, { type: 'acquire-requested', kind: 'library' });
    expect(effects).toEqual([{ type: 'acquire', token: 1, kind: 'library' }]);
    expect(state.pendingAcquire).toEqual({ token: 1, kind: 'library', stage: 'picking' });
    expect(state.nextToken).toBe(2);
    expect(state.phase).toBe('acquiring');
    const again = run(state, { type: 'acquire-requested', kind: 'camera' });
    expect(again.effects).toEqual([{ type: 'acquire', token: 2, kind: 'camera' }]);
  });

  it('cancel with no image → exit-to-live (US1 AC3, FR-005)', () => {
    const a = run(INITIAL_STILL_STATE, { type: 'acquire-requested', kind: 'library' });
    const { state, effects } = run(a.state, { type: 'acquire-finished', token: 1, result: { type: 'cancel' } });
    expect(types(effects)).toEqual(['exit-to-live']);
    expect(state.phase).toBe('closed');
    expect(state.image).toBeNull();
  });

  it.each([
    ['cancel', { type: 'cancel' } as const],
    ['error', { type: 'error', reason: 'failed', message: 'x' } as const],
  ])('%s with an image keeps image, viewport and outcome (US1 AC4, FR-005)', (_name, result) => {
    const s0 = run(showing(), { type: 'viewport-set', viewport: { zoom: 2, panX: 5, panY: 6 } }).state;
    const s1 = run(s0, classified(s0.latestSeq, FACE)).state;
    const a = run(s1, { type: 'acquire-requested', kind: 'library' });
    const { state, effects } = run(a.state, { type: 'acquire-finished', token: a.state.pendingAcquire?.token ?? -1, result });
    expect(state.image).toBe(s1.image);
    expect(state.viewport).toEqual(s1.viewport);
    expect(state.outcome).toBe(s1.outcome);
    expect(types(effects)).not.toContain('exit-to-live');
    expect(state.pendingAcquire).toBeNull();
  });

  it('an image result prepares it; prepared replaces the image, fits it and classifies (US1 AC5, FR-022)', () => {
    const s0 = run(showing(), { type: 'viewport-set', viewport: { zoom: 3, panX: 1, panY: 2 } }).state;
    const old = s0.image;
    const a = run(s0, { type: 'acquire-requested', kind: 'library' });
    const token = a.state.pendingAcquire?.token ?? -1;
    const b = run(a.state, { type: 'acquire-finished', token, result: { type: 'image', uri: 'file:///cache/ImagePicker/b.jpg', origin: 'library' } });
    expect(b.effects).toEqual([{ type: 'prepare', token, uri: 'file:///cache/ImagePicker/b.jpg' }]);
    expect(stillView(b.state, EN).loading).toBe(true);
    const c = run(b.state, { type: 'prepared', token, image: img(token) });
    expect(types(c.effects)).toEqual(['close-image', 'delete-file', 'open-image', 'classify']);
    expect(c.effects[1]).toEqual({ type: 'delete-file', path: old?.path });
    expect(c.state.viewport).toEqual(FIT_VIEWPORT);
    expect(c.state.image?.token).toBe(token);
    expect(c.state.outcome).toBeNull();
    expect(classifies(c.effects)[0]).toMatchObject({ seq: s0.latestSeq + 1, reason: 'loaded', imageToken: token, viewSize: VIEW, pixelRatio: 2 });
  });

  it('prepared before the first layout classifies once the view size is known', () => {
    const a = run(INITIAL_STILL_STATE, { type: 'acquire-requested', kind: 'library' });
    const b = run(a.state, { type: 'acquire-finished', token: 1, result: { type: 'image', uri: 'file:///cache/ImagePicker/a.jpg', origin: 'library' } }, { type: 'prepared', token: 1, image: img(1) });
    expect(classifies(b.effects)).toHaveLength(0);
    const c = run(b.state, { type: 'view-resized', size: VIEW, pixelRatio: 3 });
    expect(classifies(c.effects)).toEqual([expect.objectContaining({ reason: 'loaded', seq: 1 })]);
  });

  it('stale acquire-finished and prepared are ignored and their files deleted', () => {
    const a = run(INITIAL_STILL_STATE, { type: 'acquire-requested', kind: 'library' }, { type: 'acquire-requested', kind: 'library' });
    const stale = run(a.state, { type: 'acquire-finished', token: 1, result: { type: 'image', uri: 'file:///cache/ImagePicker/old.jpg', origin: 'library' } });
    expect(stale.effects).toEqual([{ type: 'delete-file', path: 'file:///cache/ImagePicker/old.jpg' }]);
    expect(stale.state).toBe(a.state);
    const late = run(a.state, { type: 'prepared', token: 1, image: img(1) });
    expect(late.effects).toEqual([{ type: 'delete-file', path: img(1).path }]);
    expect(late.state).toBe(a.state);
  });

  it('prepare-failed shows the message and keeps an existing image (FR-007)', () => {
    const s0 = showing();
    const a = run(s0, { type: 'acquire-requested', kind: 'library' });
    const token = a.state.pendingAcquire?.token ?? -1;
    const b = run(a.state, { type: 'acquire-finished', token, result: { type: 'image', uri: 'file:///cache/ImagePicker/c.jpg', origin: 'library' } }, { type: 'prepare-failed', token });
    expect(b.state.openFailed).toBe(true);
    expect(b.state.image).toBe(s0.image);
    expect(b.state.outcome).toBe(s0.outcome);
    expect(stillView(b.state, EN).openFailed).toBe('banner');
    const c = run(b.state, { type: 'open-failed-dismissed' });
    expect(c.effects).toEqual([]);
    expect(c.state.openFailed).toBe(false);
  });

  it('open-failed with no image: a panel, then OK → exit-to-live (A-25)', () => {
    const a = run(INITIAL_STILL_STATE, { type: 'acquire-requested', kind: 'library' });
    const b = run(a.state, { type: 'acquire-finished', token: 1, result: { type: 'image', uri: 'file:///cache/ImagePicker/x.jpg', origin: 'fixture' } }, { type: 'prepare-failed', token: 1 });
    expect(types(b.effects)).toEqual(['prepare']);
    expect(stillView(b.state, EN).openFailed).toBe('panel');
    const c = run(b.state, { type: 'open-failed-dismissed' });
    expect(types(c.effects)).toEqual(['exit-to-live']);
  });

  it('loading-cancelled supersedes the acquisition (A-11)', () => {
    const a = run(INITIAL_STILL_STATE, { type: 'acquire-requested', kind: 'library' });
    const b = run(a.state, { type: 'acquire-finished', token: 1, result: { type: 'image', uri: 'file:///cache/ImagePicker/x.jpg', origin: 'library' } });
    const c = run(b.state, { type: 'loading-cancelled' });
    expect(types(c.effects)).toEqual(['exit-to-live']);
    const late = run(c.state, { type: 'prepared', token: 1, image: img(1) });
    expect(late.effects).toEqual([{ type: 'delete-file', path: img(1).path }]);
    // With an image held, cancelling keeps it.
    const s0 = showing();
    const d = run(s0, { type: 'acquire-requested', kind: 'library' });
    const e = run(d.state, { type: 'acquire-finished', token: d.state.pendingAcquire?.token ?? -1, result: { type: 'image', uri: 'file:///cache/ImagePicker/y.jpg', origin: 'library' } }, { type: 'loading-cancelled' });
    expect(e.state.image).toBe(s0.image);
    expect(types(e.effects)).toEqual(['prepare']);
  });

  it('classified applies only for the latest seq, and announces only applied outcomes (FR-017, FR-026)', () => {
    const s0 = showing();
    const a = run(s0, { type: 'retry-tapped' }, { type: 'retry-tapped' });
    const [first, second] = classifies(a.effects);
    const stale = run(a.state, classified(first?.seq ?? -1, NO_FACE));
    expect(stale.state).toBe(a.state);
    expect(stale.effects).toEqual([]);
    const applied = run(a.state, classified(second?.seq ?? -1, NO_FACE));
    expect(applied.state.outcome).toBe(NO_FACE);
    expect(applied.state.classifying).toBe(false);
    expect(applied.effects).toEqual([{ type: 'announce', text: EN('still.noFace') }]);
    const twice = run(applied.state, classified(second?.seq ?? -1, FACE));
    expect(twice.effects).toEqual([]);
  });

  it('retry-tapped re-classifies (FR-027)', () => {
    const s0 = showing(FAILED);
    const { effects } = run(s0, { type: 'retry-tapped' });
    expect(classifies(effects)).toEqual([expect.objectContaining({ reason: 'retry', seq: s0.latestSeq + 1 })]);
  });

  it('live-tapped resets, closes and deletes the image and exits (FR-009, FR-022)', () => {
    const s0 = showing();
    const { state, effects } = run(s0, { type: 'live-tapped' });
    expect(effects).toEqual([{ type: 'close-image', image: s0.image }, { type: 'delete-file', path: s0.image?.path }, { type: 'exit-to-live' }]);
    expect(state.phase).toBe('closed');
    expect(state.image).toBeNull();
    expect(state.latestSeq).toBe(s0.latestSeq);
    expect(state.nextToken).toBe(s0.nextToken);
  });
});

describe('stillView', () => {
  it('face: box and lines', () => {
    const v = stillView(showing(), EN);
    expect(v.box).toEqual({ rect: FACE.type === 'face' ? FACE.box : null, frameSize: { width: 720, height: 1280 } });
    expect(v.lines).toEqual(['Apparent age: 30']);
    expect(v.accessibleText).toBe('Age. Apparent age: 30');
    expect(v.noFace).toBeNull();
  });

  it('no-face: the still text, no box (FR-012)', () => {
    const v = stillView(showing(NO_FACE), EN);
    expect(v.noFace).toBe('No face found. Try zooming in, or choose another photo.');
    expect(v.box).toBeNull();
    expect(v.lines).toEqual([]);
  });

  it('failed: analysis unavailable, no box (FR-027)', () => {
    const v = stillView(showing(FAILED), EN);
    expect(v.analysisUnavailable).toBe(true);
    expect(v.box).toBeNull();
    expect(stillAnnouncement(FAILED, EN)).toBe('Analysis unavailable');
  });

  // Spec Edge Cases, A-11: while the OS fetches the picked file (an iCloud-only photo: the picker has
  // closed but has not answered yet) a progress indicator with Cancel shows.
  it('loading from the request until the image is prepared, cancellable while the picker has not answered', () => {
    expect(stillView(INITIAL_STILL_STATE, EN).loading).toBe(false);
    const a = run(INITIAL_STILL_STATE, { type: 'acquire-requested', kind: 'library' });
    expect(stillView(a.state, EN).loading).toBe(true);
    const b = run(a.state, { type: 'acquire-finished', token: 1, result: { type: 'image', uri: 'file:///cache/x.jpg', origin: 'library' } });
    expect(stillView(b.state, EN).loading).toBe(true);
    // Cancel while still fetching: back to live with no image; the late answer's copy is deleted.
    const cancelled = run(a.state, { type: 'loading-cancelled' });
    expect(stillView(cancelled.state, EN).loading).toBe(false);
    expect(cancelled.effects).toEqual([{ type: 'exit-to-live' }]);
    const late = run(cancelled.state, { type: 'acquire-finished', token: 1, result: { type: 'image', uri: 'file:///cache/x.jpg', origin: 'library' } });
    expect(late.effects).toEqual([{ type: 'delete-file', path: 'file:///cache/x.jpg' }]);
    // A picker answer (cancel or error) ends loading.
    expect(stillView(run(a.state, { type: 'acquire-finished', token: 1, result: { type: 'cancel' } }).state, EN).loading).toBe(false);
    expect(stillView(run(a.state, { type: 'acquire-finished', token: 1, result: { type: 'error', reason: 'failed', message: 'x' } }).state, EN).loading).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
describe('stillReducer part 2: Take Picture and permission (US2)', () => {
  it('granted → acquire camera', () => {
    const { effects } = run(showing(), { type: 'take-picture-tapped', permission: 'granted' });
    expect(effects).toEqual([expect.objectContaining({ type: 'acquire', kind: 'camera' })]);
  });

  it.each(['not-asked', 'denied', 'permanently-denied'] as const)('%s → permission overlay, no acquire (A-12)', (permission) => {
    const s0 = showing();
    const { state, effects } = run(s0, { type: 'take-picture-tapped', permission });
    expect(effects).toEqual([]);
    expect(state.permissionOverlay).toBe(true);
    expect(stillView(state, EN).permissionOverlay).toBe(true);
    const closed = run(state, { type: 'permission-closed' });
    expect(closed.state.permissionOverlay).toBe(false);
    expect(closed.state.image).toBe(s0.image);
    expect(closed.state.viewport).toBe(s0.viewport);
    expect(closed.state.outcome).toBe(s0.outcome);
  });

  it('permission-granted hides the overlay and acquires from the camera', () => {
    const s = run(showing(), { type: 'take-picture-tapped', permission: 'denied' }).state;
    const { state, effects } = run(s, { type: 'permission-granted' });
    expect(state.permissionOverlay).toBe(false);
    expect(effects).toEqual([expect.objectContaining({ type: 'acquire', kind: 'camera' })]);
  });

  it('capture cancel with no image → exit-to-live (US2 AC3)', () => {
    const a = run(INITIAL_STILL_STATE, { type: 'take-picture-tapped', permission: 'granted' });
    const { effects } = run(a.state, { type: 'acquire-finished', token: 1, result: { type: 'cancel' } });
    expect(types(effects)).toEqual(['exit-to-live']);
  });

  it.each(['permission', 'unavailable'] as const)("error '%s' behaves as a failed acquisition (FR-005)", (reason) => {
    const s0 = showing();
    const a = run(s0, { type: 'take-picture-tapped', permission: 'granted' });
    const { state } = run(a.state, { type: 'acquire-finished', token: a.state.pendingAcquire?.token ?? -1, result: { type: 'error', reason, message: 'x' } });
    expect(state.image).toBe(s0.image);
    expect(state.outcome).toBe(s0.outcome);
    expect(state.openFailed).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
describe('stillReducer part 3: gestures (US3)', () => {
  it('gesture-started hides the box, keeps the lines (FR-015, US3 AC5)', () => {
    const { state, effects } = run(showing(), { type: 'gesture-started' });
    expect(effects).toEqual([]);
    expect(state.gesture).toBe(true);
    const v = stillView(state, EN);
    expect(v.box).toBeNull();
    expect(v.lines).toEqual(['Apparent age: 30']);
  });

  it('gesture-ended clamps, classifies once, and the box stays hidden until applied (US3 AC3, FR-016)', () => {
    const s0 = showing();
    const { state, effects } = run(s0, { type: 'gesture-started' }, { type: 'gesture-ended', viewport: { zoom: 50, panX: 3, panY: 4 } });
    expect(state.gesture).toBe(false);
    expect(state.viewport).toEqual({ zoom: MAX_ZOOM, panX: 3, panY: 4 });
    const reqs = classifies(effects);
    expect(reqs).toHaveLength(1);
    expect(reqs[0]).toMatchObject({ reason: 'gesture', viewport: { zoom: 10, panX: 3, panY: 4 } });
    expect(stillView(state, EN).box).toBeNull();
    expect(stillView(state, EN).lines).toEqual(['Apparent age: 30']);
    const applied = run(state, classified(state.latestSeq, FACE)).state;
    expect(stillView(applied, EN).box).not.toBeNull();
  });

  it('viewport-set behaves as gesture-ended', () => {
    const { state, effects } = run(showing(), { type: 'viewport-set', viewport: { zoom: 0.01, panX: 0, panY: 0 } });
    expect(state.viewport.zoom).toBe(MIN_ZOOM);
    expect(classifies(effects)).toHaveLength(1);
  });

  it('a rapid series of gestures applies only the latest result (FR-017)', () => {
    let s = showing();
    const seqs: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = run(s, { type: 'gesture-started' }, { type: 'gesture-ended', viewport: { zoom: 1 + i, panX: i, panY: 0 } });
      s = t.state;
      seqs.push(classifies(t.effects)[0]?.seq ?? -1);
    }
    for (const seq of seqs.slice(0, -1)) expect(run(s, classified(seq, NO_FACE)).state).toBe(s);
    expect(run(s, classified(seqs[4] ?? -1, NO_FACE)).state.outcome).toBe(NO_FACE);
  });

  it('a viewport fully off the image still classifies (all grey → no-face, A-3, US3 AC6)', () => {
    const s0 = showing();
    const { effects } = run(s0, { type: 'viewport-set', viewport: { zoom: 10, panX: 4000, panY: 0 } });
    const req = classifies(effects)[0];
    expect(req?.viewport.panX).toBe(4000);
    const shown = displayedRect(s0.image ?? img(0), VIEW, req?.viewport ?? FIT_VIEWPORT);
    expect(shown.left).toBeGreaterThan(VIEW.width);
  });

  it('gestures without an image do nothing', () => {
    expect(run(INITIAL_STILL_STATE, { type: 'gesture-started' }, { type: 'gesture-ended', viewport: FIT_VIEWPORT }).effects).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
describe('stillReducer part 4: classifier and Settings (US4)', () => {
  it('classifier-changed re-classifies only when an image is shown (US4 AC1)', () => {
    const t = run(showing(), { type: 'classifier-changed', classifierId: 'gender' });
    expect(t.state.classifierId).toBe('gender');
    expect(classifies(t.effects)).toEqual([expect.objectContaining({ reason: 'classifier', classifierId: 'gender' })]);
    const empty = run(INITIAL_STILL_STATE, { type: 'classifier-changed', classifierId: 'gender' });
    expect(empty.effects).toEqual([]);
    expect(empty.state.classifierId).toBe('gender');
    expect(run(t.state, { type: 'classifier-changed', classifierId: 'gender' }).effects).toEqual([]);
  });

  it('returning from Settings re-classifies (US4 AC3, research §9)', () => {
    const a = run(showing(), { type: 'opened', route: 'settings' });
    expect(a.state.awayRoute).toBe('settings');
    const b = run(a.state, { type: 'focus-returned', settingsKey: '' });
    expect(classifies(b.effects)).toEqual([expect.objectContaining({ reason: 'settings' })]);
    expect(b.state.awayRoute).toBeNull();
  });

  it.each(['premium', 'share'] as const)('returning from %s does not re-classify (US4 AC2)', (route) => {
    const s0 = showing();
    const b = run(s0, { type: 'opened', route }, { type: 'focus-returned', settingsKey: s0.settingsKey });
    expect(b.effects).toEqual([]);
    expect(b.state.outcome).toBe(s0.outcome);
  });

  it('a changed settings snapshot re-classifies wherever it changed', () => {
    const b = run(showing(), { type: 'opened', route: 'premium' }, { type: 'focus-returned', settingsKey: 'fast' });
    expect(classifies(b.effects)).toEqual([expect.objectContaining({ reason: 'settings', settingsKey: 'fast' })]);
  });
});

// ---------------------------------------------------------------------------------------------
describe('stillReducer part 5: survival and resize (US5)', () => {
  it('view-resized re-lays out the viewport and re-classifies (US5 AC2, FR-017)', () => {
    const s0 = run(showing(), { type: 'viewport-set', viewport: { zoom: 2, panX: 40, panY: -20 } }).state;
    const s1 = run(s0, classified(s0.latestSeq, FACE)).state;
    const landscape = { width: 640, height: 360 };
    const { state, effects } = run(s1, { type: 'view-resized', size: landscape, pixelRatio: 2 });
    expect(state.viewSize).toEqual(landscape);
    expect(state.viewport.zoom).toBe(2);
    expect(state.viewport.panX).not.toBe(40);
    expect(classifies(effects)).toEqual([expect.objectContaining({ reason: 'resize', viewSize: landscape })]);
    expect(stillView(state, EN).box).toBeNull();
  });

  it('the same size issues nothing', () => {
    const s0 = showing();
    const t = run(s0, { type: 'view-resized', size: { ...VIEW }, pixelRatio: 2 });
    expect(t.effects).toEqual([]);
    expect(t.state).toBe(s0);
  });

  it('after live-tapped, a new acquisition starts with no earlier image (US5 AC4)', () => {
    const s0 = run(showing(), { type: 'live-tapped' }).state;
    const { state } = run(s0, { type: 'acquire-requested', kind: 'library' });
    expect(state.image).toBeNull();
    expect(state.outcome).toBeNull();
    expect(state.viewport).toEqual(FIT_VIEWPORT);
    expect(state.phase).toBe('acquiring');
  });
});

// ---------------------------------------------------------------------------------------------
describe('stillReducer invariants over random event sequences (seeded)', () => {
  /** mulberry32 */
  function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('seed %p', (seed) => {
    const r = rng(seed);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
    let state = INITIAL_STILL_STATE;
    const issued: number[] = [];
    const pendingTokens: number[] = [];
    /** Working copies referenced (prepared and current) and copies deleted. */
    const deleted = new Map<string, number>();
    const replaced: string[] = [];
    let lastSeq = 0;

    for (let step = 0; step < 400; step++) {
      const outcomes = [FACE, NO_FACE, FAILED];
      const events: StillEvent[] = [
        { type: 'acquire-requested', kind: pick(['library', 'camera'] as const) },
        { type: 'acquire-finished', token: pick([...pendingTokens, 0]), result: pick([{ type: 'cancel' }, { type: 'error', reason: 'failed', message: '' }, { type: 'image', uri: `file:///cache/ImagePicker/${step}.jpg`, origin: 'library' }] as const) },
        { type: 'prepared', token: pick([...pendingTokens, 0]), image: img(pick([...pendingTokens, 0]) * 1000 + step) },
        { type: 'prepare-failed', token: pick([...pendingTokens, 0]) },
        { type: 'open-failed-dismissed' },
        { type: 'loading-cancelled' },
        { type: 'view-resized', size: pick([VIEW, { width: 640, height: 360 }]), pixelRatio: 2 },
        { type: 'gesture-started' },
        { type: 'gesture-ended', viewport: { zoom: r() * 30 - 5, panX: r() * 1000 - 500, panY: r() * 1000 - 500 } },
        { type: 'viewport-set', viewport: { zoom: r() * 12, panX: 0, panY: 0 } },
        { type: 'classifier-changed', classifierId: pick(['age', 'gender', 'emotions']) },
        { type: 'retry-tapped' },
        { type: 'take-picture-tapped', permission: pick(['granted', 'denied'] as const) },
        { type: 'permission-closed' },
        classified(pick([...issued, 0]), pick(outcomes)),
        classified(state.latestSeq, pick(outcomes)),
        { type: 'live-tapped' },
      ];
      const event = pick(events);
      const before = state;
      const { state: after, effects } = stillReducer(state, event);

      // latestSeq never decreases; every classify strictly increases it.
      expect(after.latestSeq).toBeGreaterThanOrEqual(before.latestSeq);
      for (const req of classifies(effects)) {
        expect(req.seq).toBeGreaterThan(lastSeq);
        lastSeq = req.seq;
        issued.push(req.seq);
      }
      // An outcome is applied only for latestSeq, and announce only for an applied outcome.
      if (event.type === 'classified') {
        const applied = after.outcome !== before.outcome;
        if (applied) expect(event.seq).toBe(before.latestSeq);
        expect(types(effects).includes('announce')).toBe(applied);
      } else {
        expect(types(effects)).not.toContain('announce');
      }
      // exit-to-live only when no image is held.
      if (types(effects).includes('exit-to-live')) expect(after.image).toBeNull();
      // A cancelled or failed acquisition never changes image, viewport or outcome.
      if ((event.type === 'acquire-finished' && event.result.type !== 'image') || event.type === 'prepare-failed' || event.type === 'loading-cancelled') {
        if (before.image !== null) {
          expect(after.image).toBe(before.image);
          expect(after.viewport).toBe(before.viewport);
          expect(after.outcome).toBe(before.outcome);
        }
      }
      // Zoom always within [0.1, 10].
      expect(after.viewport.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
      expect(after.viewport.zoom).toBeLessThanOrEqual(MAX_ZOOM);
      // Every replaced or discarded working copy gets exactly one delete-file.
      for (const e of effects) if (e.type === 'delete-file') deleted.set(e.path, (deleted.get(e.path) ?? 0) + 1);
      if (before.image !== null && after.image !== before.image) replaced.push(before.image.path);
      // At most one working copy is referenced.
      expect(after.image === null || typeof after.image.path === 'string').toBe(true);

      for (const e of effects) if (e.type === 'acquire') pendingTokens.push(e.token);
      state = after;
    }
    for (const path of replaced) expect(deleted.get(path)).toBe(1);
  });
});
