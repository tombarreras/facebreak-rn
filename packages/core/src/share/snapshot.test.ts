// The share snapshot and Share control state (contracts/share-core.md § Key signatures; data-model.md
// § Share snapshot, § Share availability; FR-001 to FR-009; A-10; tasks T009).
import { describe, expect, it } from '@jest/globals';

import { CATALOGUE } from '../classifiers/catalogue.ts';
import { EN } from '../i18n/en.ts';
import { localizationFor, messagesFor } from '../i18n/locales.ts';
import { EMPTY_METRICS } from '../live/metrics.ts';
import type { LiveViewState } from '../live/pipeline.ts';
import type { BuiltFeature, LiveScreenMode } from '../live/screen-state.ts';
import { DEFAULT_LIVE_SETTINGS } from '../live/settings.ts';
import type { StillState } from '../still/state.ts';
import { INITIAL_STILL_STATE, stillView } from '../still/state.ts';
import { liveShareControl, liveShareSnapshot, stillShareControl, stillShareSnapshot } from './snapshot.ts';
import { frame } from './test-data.ts';

const BUILT: ReadonlySet<BuiltFeature> = new Set(['share']);
const AGE = CATALOGUE.find((c) => c.id === 'age')!;
const ANCESTRY = CATALOGUE.find((c) => c.id === 'ancestry')!;
const SETTINGS = { ...DEFAULT_LIVE_SETTINGS, boxColor: '#FF0000', boxWidthPt: 7, textColor: '#00FF00', fontScale: 1.5 };

function liveView(overrides: Partial<LiveViewState> = {}): LiveViewState {
  const f = frame(480, 360, 42);
  return {
    frameSize: { width: f.width, height: f.height },
    box: { left: 10, top: 20, right: 110, bottom: 220 },
    frame: f,
    lines: ['Apparent age: 35'],
    noFace: false,
    accessibleText: 'Age. Apparent age: 35',
    analysisError: false,
    metrics: EMPTY_METRICS,
    ...overrides,
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !(value instanceof Uint8Array) && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as object)) deepFreeze(v);
  }
  return value;
}

const LIVE_CTX = {
  viewSize: { width: 360, height: 640 },
  pixelRatio: 3,
  classifier: AGE,
  messages: EN,
  settings: SETTINGS,
  direction: 'ltr' as const,
  lens: 'front' as const,
  mode: 'live' as LiveScreenMode,
};

describe('liveShareControl (FR-001 to FR-004, A-10)', () => {
  const control = (args: Partial<Parameters<typeof liveShareControl>[0]> = {}) =>
    liveShareControl({ built: BUILT, mode: 'live', cameraRunning: true, view: liveView(), busy: false, ...args });

  it('is visible when built and the camera runs, enabled with a box and a result', () => {
    expect(control()).toEqual({ visible: true, enabled: true, busy: false });
  });

  it('is hidden when not built or the camera does not run (permission denied, no camera, FR-002)', () => {
    expect(control({ built: new Set() })).toMatchObject({ visible: false, enabled: false });
    expect(control({ cameraRunning: false, mode: 'denied' })).toMatchObject({ visible: false, enabled: false });
    expect(control({ cameraRunning: false, mode: 'no-camera' })).toMatchObject({ visible: false, enabled: false });
  });

  it('is disabled without a box, without lines, with an analysis error or outside live mode (FR-003)', () => {
    expect(control({ view: liveView({ box: null, frame: null }) }).enabled).toBe(false);
    expect(control({ view: liveView({ lines: [] }) }).enabled).toBe(false);
    expect(control({ view: liveView({ analysisError: true }) }).enabled).toBe(false);
    expect(control({ mode: 'analysis-unavailable' })).toMatchObject({ visible: true, enabled: false });
  });

  it('passes busy through', () => {
    expect(control({ busy: true })).toEqual({ visible: true, enabled: true, busy: true });
  });
});

describe('liveShareSnapshot (FR-005, FR-006, FR-008, FR-009)', () => {
  it('returns null when Share is disabled', () => {
    expect(liveShareSnapshot(liveView({ box: null, frame: null }), LIVE_CTX)).toBeNull();
    expect(liveShareSnapshot(liveView({ lines: [] }), LIVE_CTX)).toBeNull();
    expect(liveShareSnapshot(liveView({ analysisError: true }), LIVE_CTX)).toBeNull();
    expect(liveShareSnapshot(liveView(), { ...LIVE_CTX, mode: 'paused' })).toBeNull();
    expect(liveShareSnapshot(liveView(), { ...LIVE_CTX, viewSize: { width: 0, height: 0 } })).toBeNull();
  });

  it('holds the displayed frame, box and lines by identity, mirroring, settings and the header template', () => {
    const view = deepFreeze(liveView());
    const snapshot = liveShareSnapshot(view, LIVE_CTX);
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;
    expect(snapshot.source).toBe('live');
    expect(snapshot.frame).toBe(view.frame);
    expect(snapshot.box).toBe(view.box);
    expect(snapshot.lines).toBe(view.lines);
    expect(snapshot.mirrored).toBe(true);
    expect(snapshot.classifierId).toBe('age');
    expect(snapshot.classifierName).toBe('Age');
    expect(snapshot.framing).toEqual([{ key: 'framing.entertainment', text: EN('framing.entertainment') }]);
    expect(snapshot.headerTemplate).toBe(EN('share.header'));
    expect(snapshot.style).toEqual({ boxColor: '#FF0000', boxWidthPt: 7, textColor: '#00FF00', fontScale: 1.5 });
    expect(snapshot.viewSize).toEqual({ width: 360, height: 640 });
    expect(snapshot.pixelRatio).toBe(3);
    expect(snapshot.direction).toBe('ltr');
    expect(liveShareSnapshot(view, { ...LIVE_CTX, lens: 'back' })?.mirrored).toBe(false);
  });

  // 008 data-model.md Localization.direction: the snapshot carries the app language's direction.
  it('takes its direction and header from the localization (008)', () => {
    const ar = localizationFor('ar');
    const snapshot = liveShareSnapshot(liveView(), { ...LIVE_CTX, messages: ar.messages, direction: ar.direction });
    expect(snapshot?.direction).toBe('rtl');
    expect(snapshot?.headerTemplate).toBe(ar.messages('share.header'));
    expect(snapshot?.headerTemplate).toContain('{logo}');
  });

  it('localizes the classifier name without the premium marker and adds the Ancestry framing line', () => {
    const snapshot = liveShareSnapshot(liveView(), { ...LIVE_CTX, classifier: ANCESTRY, messages: messagesFor('es') });
    expect(snapshot?.classifierName).toBe(messagesFor('es')('classifier.ancestry'));
    expect(snapshot?.classifierName.startsWith('* ')).toBe(false);
    expect(snapshot?.framing.map((f) => f.key)).toEqual(['framing.entertainment', 'framing.ancestry']);
  });
});

function shownState(overrides: Partial<StillState> = {}): StillState {
  return {
    ...INITIAL_STILL_STATE,
    phase: 'showing',
    image: { token: 1, path: 'file:///cache/still/1.jpg', width: 600, height: 800, origin: 'library' },
    viewport: { zoom: 2, panX: 10, panY: -20 },
    viewSize: { width: 300, height: 400 },
    pixelRatio: 2,
    outcome: { type: 'face', box: { left: 50, top: 60, right: 150, bottom: 200 }, frameSize: { width: 600, height: 800 }, lines: ['Apparent age: 35'], accessibleText: 'Age. Apparent age: 35' },
    ...overrides,
  };
}

const STILL_CTX = { viewSize: { width: 300, height: 400 }, pixelRatio: 2, classifier: AGE, messages: EN, settings: SETTINGS, direction: 'ltr' as const };

describe('stillShareControl (FR-001, FR-003, A-10)', () => {
  const control = (state: StillState, busy = false) => stillShareControl({ built: BUILT, state, view: stillView(state, EN), busy });

  it('is visible when built, independent of the camera, enabled with a shown box and result', () => {
    expect(control(shownState())).toEqual({ visible: true, enabled: true, busy: false });
    expect(stillShareControl({ built: new Set(), state: shownState(), view: stillView(shownState(), EN), busy: false })).toMatchObject({ visible: false, enabled: false });
  });

  it('is disabled with no face, while loading, after a failure, during a gesture and with a stale box', () => {
    expect(control(shownState({ outcome: { type: 'no-face', accessibleText: '' } })).enabled).toBe(false);
    expect(control(shownState({ outcome: { type: 'failed' } })).enabled).toBe(false);
    expect(control(shownState({ pendingAcquire: { token: 2, kind: 'library', stage: 'picking' } })).enabled).toBe(false);
    expect(control(shownState({ gesture: true })).enabled).toBe(false);
    expect(control(shownState({ boxStale: true })).enabled).toBe(false);
    expect(control(shownState({ phase: 'preparing' })).enabled).toBe(false);
  });

  it('passes busy through', () => {
    expect(control(shownState(), true).busy).toBe(true);
  });
});

describe('stillShareSnapshot (FR-005, FR-007, FR-009)', () => {
  it('returns null when Share is disabled', () => {
    const state = shownState({ gesture: true });
    expect(stillShareSnapshot(state, stillView(state, EN), STILL_CTX)).toBeNull();
    const none = shownState({ outcome: { type: 'no-face', accessibleText: '' } });
    expect(stillShareSnapshot(none, stillView(none, EN), STILL_CTX)).toBeNull();
  });

  it('holds the working copy, viewport, box, classified frame size and the displayed lines; never mutates', () => {
    const state = deepFreeze(shownState());
    const view = deepFreeze(stillView(state, EN));
    const snapshot = stillShareSnapshot(state, view, STILL_CTX);
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;
    expect(snapshot.source).toBe('still');
    expect(snapshot.image).toEqual({ path: 'file:///cache/still/1.jpg', width: 600, height: 800 });
    expect(snapshot.viewport).toBe(state.viewport);
    expect(snapshot.box).toBe(view.box?.rect);
    expect(snapshot.frameSize).toBe(view.box?.frameSize);
    expect(snapshot.lines).toBe(view.lines);
    expect(snapshot.viewSize).toEqual({ width: 300, height: 400 });
    expect(snapshot.pixelRatio).toBe(2);
    expect(snapshot.style.boxWidthPt).toBe(7);
  });
});
