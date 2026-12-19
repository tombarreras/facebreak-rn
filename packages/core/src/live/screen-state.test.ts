import { describe, expect, it } from '@jest/globals';

import { DEFAULT_CLASSIFIER_ID } from '../classifiers/definition.ts';
import type { BuiltFeature, LiveScreenEvent, LiveScreenState } from './screen-state.ts';
import { bottomBarEntries, INITIAL_LIVE_SCREEN_STATE, liveScreenReducer, resumeKeepsWindow, screenMode, shouldRunCamera, topBarEntries } from './screen-state.ts';

const BOTH = { front: true, back: true };
const run = (state: LiveScreenState, ...events: LiveScreenEvent[]) => events.reduce(liveScreenReducer, state);
const granted = run(INITIAL_LIVE_SCREEN_STATE, { type: 'cameras-detected', cameras: BOTH }, { type: 'permission-checked', permission: 'granted' });
const NONE = new Set<BuiltFeature>();
const ALL = new Set<BuiltFeature>(['gallery', 'take-picture', 'share', 'premium-status', 'settings']);
const visible = (state: LiveScreenState, built: ReadonlySet<BuiltFeature> = NONE) =>
  bottomBarEntries(state, built)
    .filter((e) => e.visible)
    .map((e) => e.id);

describe('initial state (data-model.md LiveScreenState, A-25)', () => {
  it('starts not asked, cameras unknown, foreground and focused, no errors, default classifier', () => {
    expect(INITIAL_LIVE_SCREEN_STATE).toEqual({
      permission: 'not-asked',
      cameras: 'unknown',
      lens: null,
      explanationAcknowledged: false,
      requesting: false,
      foreground: true,
      focused: true,
      sourceError: null,
      analysisError: false,
      classifierId: DEFAULT_CLASSIFIER_ID,
      // 005 data-model.md § Live screen additions: two new fields, both false initially.
      sharing: false,
      pausedForShare: false,
    });
    expect(screenMode(INITIAL_LIVE_SCREEN_STATE)).toBe('checking');
  });

  it('cameras-detected sets the cameras and the default lens and leaves checking (FR-007)', () => {
    const s = run(INITIAL_LIVE_SCREEN_STATE, { type: 'cameras-detected', cameras: BOTH });
    expect(s.cameras).toEqual(BOTH);
    expect(s.lens).toBe('front');
    expect(screenMode(s)).toBe('explain');
    expect(run(INITIAL_LIVE_SCREEN_STATE, { type: 'cameras-detected', cameras: { front: false, back: true } }).lens).toBe('back');
  });

  it('cameras-detected keeps the current lens while it still exists', () => {
    const back = run(granted, { type: 'switch-lens' });
    expect(run(back, { type: 'cameras-detected', cameras: BOTH }).lens).toBe('back');
    expect(run(back, { type: 'cameras-detected', cameras: { front: true, back: false } }).lens).toBe('front');
  });
});

describe('screenMode and shouldRunCamera', () => {
  it('is live with permission and cameras', () => {
    expect(screenMode(granted)).toBe('live');
    expect(shouldRunCamera(granted)).toBe(true);
  });

  it('pauses in the background and when blurred (FR-036)', () => {
    const bg = run(granted, { type: 'app-background' });
    expect(screenMode(bg)).toBe('paused');
    expect(shouldRunCamera(bg)).toBe(false);
    expect(screenMode(run(bg, { type: 'app-foreground' }))).toBe('live');
    const blurred = run(granted, { type: 'blur' });
    expect(screenMode(blurred)).toBe('paused');
    expect(screenMode(run(blurred, { type: 'focus' }))).toBe('live');
  });

  it('shows camera-unavailable on a source error and recovers on retry', () => {
    const s = run(granted, { type: 'source-error', error: { code: 'camera-unavailable', message: 'busy' } });
    expect(screenMode(s)).toBe('camera-unavailable');
    expect(shouldRunCamera(s)).toBe(false);
    expect(screenMode(run(s, { type: 'retry-tapped' }))).toBe('live');
  });

  it('shows analysis-unavailable on an analysis error, keeps the camera running, and recovers', () => {
    const s = run(granted, { type: 'analysis-error' });
    expect(screenMode(s)).toBe('analysis-unavailable');
    expect(shouldRunCamera(s)).toBe(true);
    expect(screenMode(run(s, { type: 'analysis-recovered' }))).toBe('live');
    expect(screenMode(run(s, { type: 'retry-tapped' }))).toBe('live');
  });
});

describe('permission flow (US2, FR-001 to FR-006, A-6, A-7)', () => {
  const cams = run(INITIAL_LIVE_SCREEN_STATE, { type: 'cameras-detected', cameras: BOTH });

  it('lists the modes in table order', () => {
    expect(screenMode(cams)).toBe('explain');
    const requesting = run(cams, { type: 'continue-tapped' });
    expect(requesting.explanationAcknowledged).toBe(true);
    expect(requesting.requesting).toBe(true);
    expect(screenMode(requesting)).toBe('requesting');
    expect(screenMode(run(cams, { type: 'permission-checked', permission: 'denied' }))).toBe('denied');
    expect(screenMode(run(cams, { type: 'permission-checked', permission: 'permanently-denied' }))).toBe('permanently-denied');
    // permission rows come before paused
    expect(screenMode(run(cams, { type: 'app-background' }))).toBe('explain');
  });

  it('goes live as soon as the answer is granted, with no further event (US2 AC2)', () => {
    const s = run(cams, { type: 'continue-tapped' }, { type: 'permission-answered', permission: 'granted' });
    expect(screenMode(s)).toBe('live');
    expect(s.requesting).toBe(false);
  });

  it('ask-again from denied goes straight to the prompt (A-7)', () => {
    const denied = run(cams, { type: 'continue-tapped' }, { type: 'permission-answered', permission: 'denied' });
    expect(screenMode(denied)).toBe('denied');
    const again = run(denied, { type: 'ask-again-tapped' });
    expect(screenMode(again)).toBe('requesting');
    expect(again.explanationAcknowledged).toBe(true);
    expect(run(cams, { type: 'ask-again-tapped' })).toBe(cams);
  });

  it('open-settings does not change the permission', () => {
    const blocked = run(cams, { type: 'permission-checked', permission: 'permanently-denied' });
    expect(run(blocked, { type: 'open-settings-tapped' })).toBe(blocked);
  });

  it('a grant in Settings is picked up on return to the app (US2 AC5, FR-005)', () => {
    const blocked = run(cams, { type: 'permission-checked', permission: 'permanently-denied' }, { type: 'app-background' });
    const back = run(blocked, { type: 'app-foreground' }, { type: 'permission-checked', permission: 'granted' });
    expect(screenMode(back)).toBe('live');
  });

  it('a permission revoked while in the background shows the denied screens without an error', () => {
    const bg = run(granted, { type: 'app-background' });
    const revoked = run(bg, { type: 'app-foreground' }, { type: 'permission-checked', permission: 'not-asked' });
    expect(screenMode(revoked)).toBe('explain');
    expect(screenMode(run(bg, { type: 'app-foreground' }, { type: 'permission-checked', permission: 'permanently-denied' }))).toBe('permanently-denied');
    expect(revoked.sourceError).toBeNull();
  });

  it('continue-tapped does nothing outside the explanation', () => {
    expect(run(granted, { type: 'continue-tapped' })).toBe(granted);
  });
});

describe('bottomBarEntries and topBarEntries (FR-006, FR-033, FR-034, A-14)', () => {
  it('lists every entry in FR-033 order', () => {
    expect(bottomBarEntries(granted, ALL).map((e) => e.id)).toEqual(['gallery', 'take-picture', 'classifier-picker', 'switch-lens', 'share']);
  });

  it('shows all built entries while live', () => {
    expect(visible(granted, ALL)).toEqual(['gallery', 'take-picture', 'classifier-picker', 'switch-lens', 'share']);
  });

  it('hides take-picture, switch-lens and share in every non-granted mode, keeps the picker, and gallery when built', () => {
    const cams = run(INITIAL_LIVE_SCREEN_STATE, { type: 'cameras-detected', cameras: BOTH });
    for (const permission of ['not-asked', 'denied', 'permanently-denied'] as const) {
      const s = run(cams, { type: 'permission-checked', permission });
      expect(visible(s, ALL)).toEqual(['gallery', 'classifier-picker']);
      expect(visible(s)).toEqual(['classifier-picker']);
    }
  });

  it('shows only the picker and the switch in 002 (nothing else is built)', () => {
    expect(visible(granted)).toEqual(['classifier-picker', 'switch-lens']);
    expect(visible(run(granted, { type: 'analysis-error' }))).toEqual(['classifier-picker', 'switch-lens']);
    expect(visible(run(granted, { type: 'app-background' }))).toEqual(['classifier-picker']);
  });

  it("never lists the still screen's live entry (004: BottomBarEntryId gains 'live', the live bar is unchanged)", () => {
    const cams = run(INITIAL_LIVE_SCREEN_STATE, { type: 'cameras-detected', cameras: BOTH });
    for (const s of [INITIAL_LIVE_SCREEN_STATE, cams, granted, run(granted, { type: 'app-background' })]) {
      expect(bottomBarEntries(s, ALL).map((e) => e.id)).not.toContain('live');
      expect(bottomBarEntries(s, NONE).map((e) => e.id)).toEqual(['gallery', 'take-picture', 'classifier-picker', 'switch-lens', 'share']);
    }
  });

  it('shows the top-bar icons only when built', () => {
    expect(topBarEntries(NONE).filter((e) => e.visible)).toEqual([]);
    expect(topBarEntries(ALL).map((e) => e.id)).toEqual(['premium-status', 'settings']);
    expect(topBarEntries(ALL).every((e) => e.visible)).toBe(true);
  });
});

describe('cameras and lens (US4, FR-009, FR-011)', () => {
  const none = run(INITIAL_LIVE_SCREEN_STATE, { type: 'cameras-detected', cameras: { front: false, back: false } });

  it('no-camera wins over every other mode and requests no permission', () => {
    expect(screenMode(none)).toBe('no-camera');
    expect(screenMode(run(none, { type: 'permission-checked', permission: 'granted' }))).toBe('no-camera');
    expect(screenMode(run(none, { type: 'continue-tapped' }))).toBe('no-camera');
    expect(run(none, { type: 'continue-tapped' }).requesting).toBe(false);
    expect(screenMode(run(none, { type: 'analysis-error' }, { type: 'app-background' }))).toBe('no-camera');
    expect(shouldRunCamera(none)).toBe(false);
  });

  it('switch-lens toggles only when both cameras exist', () => {
    const back = run(granted, { type: 'switch-lens' });
    expect(back.lens).toBe('back');
    expect(run(back, { type: 'switch-lens' }).lens).toBe('front');
    const frontOnly = run(INITIAL_LIVE_SCREEN_STATE, { type: 'cameras-detected', cameras: { front: true, back: false } });
    expect(run(frontOnly, { type: 'switch-lens' }).lens).toBe('front');
  });

  it('shows switch-lens only with both cameras while the camera runs', () => {
    const backOnly = run(INITIAL_LIVE_SCREEN_STATE, { type: 'cameras-detected', cameras: { front: false, back: true } }, { type: 'permission-checked', permission: 'granted' });
    expect(visible(backOnly)).toEqual(['classifier-picker']);
    expect(visible(none)).toEqual(['classifier-picker']);
  });

  it('has no rotation event: the lens survives layout changes', () => {
    const back = run(granted, { type: 'switch-lens' });
    expect(run(back, { type: 'app-foreground' }, { type: 'focus' }).lens).toBe('back');
  });
});

describe('classifier selection (US3 AC1)', () => {
  it('defaults to Age and changes on classifier-selected', () => {
    expect(granted.classifierId).toBe('age');
    expect(run(granted, { type: 'classifier-selected', classifierId: 'x' }).classifierId).toBe('x');
    expect(run(granted, { type: 'classifier-selected', classifierId: 'age' })).toBe(granted);
  });
});

// 005 data-model.md § Live screen additions; research A-13 (tasks T051).
describe('share pause keeps the averaging window (005 A-13)', () => {
  const live = granted;

  it('share-started sets sharing; share-ended clears it; neither changes the mode', () => {
    const s = run(live, { type: 'share-started' });
    expect(s.sharing).toBe(true);
    expect(screenMode(s)).toBe('live');
    expect(run(s, { type: 'share-started' })).toBe(s);
    const e = run(s, { type: 'share-ended' });
    expect(e.sharing).toBe(false);
    expect(run(e, { type: 'share-ended' })).toBe(e);
  });

  it('app-background while sharing sets pausedForShare; resumeKeepsWindow is true exactly then', () => {
    const paused = run(live, { type: 'share-started' }, { type: 'app-background' });
    expect(paused.pausedForShare).toBe(true);
    expect(screenMode(paused)).toBe('paused');
    expect(resumeKeepsWindow(paused)).toBe(true);
    // The sheet closing does not clear the flag: the restart that follows still keeps the window.
    const back = run(paused, { type: 'share-ended' }, { type: 'app-foreground' });
    expect(shouldRunCamera(back)).toBe(true);
    expect(resumeKeepsWindow(back)).toBe(true);
    const cleared = run(back, { type: 'share-pause-resumed' });
    expect(cleared.pausedForShare).toBe(false);
    expect(resumeKeepsWindow(cleared)).toBe(false);
    expect(run(cleared, { type: 'share-pause-resumed' })).toBe(cleared);
  });

  it('an ordinary background does not set pausedForShare', () => {
    const s = run(live, { type: 'app-background' });
    expect(s.pausedForShare).toBe(false);
    expect(resumeKeepsWindow(run(s, { type: 'app-foreground' }))).toBe(false);
    expect(resumeKeepsWindow(live)).toBe(false);
  });

  it('a share that starts while already in the background does not mark the pause', () => {
    const s = run(live, { type: 'app-background' }, { type: 'share-started' });
    expect(s.pausedForShare).toBe(false);
  });
});
