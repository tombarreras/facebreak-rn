// The share controller (contracts/share-core.md § controller.ts; data-model.md § Share controller;
// FR-021 to FR-026, FR-029; SC-004; tasks T008).
import { describe, expect, it } from '@jest/globals';

import type { ShareEffect, ShareEvent, ShareState } from './controller.ts';
import { INITIAL_SHARE_STATE, shareBusy, shareReducer } from './controller.ts';
import { liveSnapshot } from './test-data.ts';

const snapshot = liveSnapshot();

function run(events: ShareEvent[], from: ShareState = INITIAL_SHARE_STATE): { state: ShareState; effects: ShareEffect[] } {
  let state = from;
  const effects: ShareEffect[] = [];
  for (const event of events) {
    const t = shareReducer(state, event);
    state = t.state;
    effects.push(...t.effects);
  }
  return { state, effects };
}

describe('shareReducer transitions', () => {
  it('idle + tapped with a snapshot → composing (token+1) with interaction, clear-files, compose in order', () => {
    const t = shareReducer(INITIAL_SHARE_STATE, { type: 'tapped', snapshot });
    expect(t.state).toEqual({ phase: 'composing', token: 1, currentFile: null, lastOutcome: null, failedNotice: 0 });
    expect(t.effects).toEqual([{ type: 'interaction' }, { type: 'clear-files' }, { type: 'compose', token: 1, snapshot }]);
    expect(shareBusy(t.state)).toBe(true);
  });

  it('tapped with null (disabled) does nothing (FR-003)', () => {
    const t = shareReducer(INITIAL_SHARE_STATE, { type: 'tapped', snapshot: null });
    expect(t.state).toBe(INITIAL_SHARE_STATE);
    expect(t.effects).toEqual([]);
  });

  it('taps while composing or with the sheet open are ignored (FR-021)', () => {
    const composing = run([{ type: 'tapped', snapshot }]).state;
    expect(shareReducer(composing, { type: 'tapped', snapshot })).toEqual({ state: composing, effects: [] });
    const sheet = run([{ type: 'composed', token: 1, fileUri: 'f1' }], composing).state;
    expect(sheet.phase).toBe('sheet');
    expect(shareReducer(sheet, { type: 'tapped', snapshot })).toEqual({ state: sheet, effects: [] });
  });

  it('composed → sheet with hand-off', () => {
    const { state, effects } = run([{ type: 'tapped', snapshot }, { type: 'composed', token: 1, fileUri: 'f1' }]);
    expect(state).toMatchObject({ phase: 'sheet', currentFile: 'f1' });
    expect(effects.at(-1)).toEqual({ type: 'hand-off', token: 1, fileUri: 'f1' });
  });

  it('compose-failed → idle, failed, deletes the planned file and shows the failure once', () => {
    const { state, effects } = run([{ type: 'tapped', snapshot }, { type: 'compose-failed', token: 1, fileUri: 'f1' }]);
    expect(state).toMatchObject({ phase: 'idle', lastOutcome: 'failed', failedNotice: 1, currentFile: null });
    expect(effects.slice(3)).toEqual([{ type: 'delete-file', fileUri: 'f1' }, { type: 'show-failed' }]);
  });

  it.each(['completed', 'cancelled'] as const)('handed-off %s → idle, file kept, no message (FR-022, FR-026)', (outcome) => {
    const { state, effects } = run([{ type: 'tapped', snapshot }, { type: 'composed', token: 1, fileUri: 'f1' }, { type: 'handed-off', token: 1, outcome }]);
    expect(state).toEqual({ phase: 'idle', token: 1, currentFile: 'f1', lastOutcome: outcome, failedNotice: 0 });
    expect(effects.filter((e) => e.type === 'delete-file' || e.type === 'show-failed')).toEqual([]);
  });

  it('hand-off-failed → idle, failed, deletes the file, shows the failure', () => {
    const { state, effects } = run([{ type: 'tapped', snapshot }, { type: 'composed', token: 1, fileUri: 'f1' }, { type: 'hand-off-failed', token: 1 }]);
    expect(state).toMatchObject({ phase: 'idle', lastOutcome: 'failed', failedNotice: 1, currentFile: null });
    expect(effects.slice(-2)).toEqual([{ type: 'delete-file', fileUri: 'f1' }, { type: 'show-failed' }]);
  });

  it('ignores events with a stale token', () => {
    const composing = run([{ type: 'tapped', snapshot }]).state;
    for (const event of [
      { type: 'composed', token: 0, fileUri: 'x' },
      { type: 'compose-failed', token: 2 },
      { type: 'handed-off', token: 0, outcome: 'completed' },
      { type: 'hand-off-failed', token: 9 },
    ] as ShareEvent[]) {
      expect(shareReducer(composing, event)).toEqual({ state: composing, effects: [] });
    }
    // Events for the wrong phase are ignored too.
    expect(shareReducer(INITIAL_SHARE_STATE, { type: 'handed-off', token: 0, outcome: 'completed' }).effects).toEqual([]);
  });
});

describe('shareReducer invariants over ten shares with mixed outcomes (SC-004, FR-023, FR-029)', () => {
  type Outcome = 'completed' | 'cancelled' | 'compose-fail' | 'hand-off-fail';
  const outcomes: Outcome[] = ['completed', 'compose-fail', 'cancelled', 'hand-off-fail', 'completed', 'completed', 'compose-fail', 'hand-off-fail', 'cancelled', 'completed'];

  it('keeps at most one file, shows the failure at most once and counts one interaction per accepted tap', () => {
    const files = new Set<string>();
    let state = INITIAL_SHARE_STATE;
    let interactions = 0;
    let shown = 0;
    const apply = (event: ShareEvent) => {
      const t = shareReducer(state, event);
      state = t.state;
      for (const effect of t.effects) {
        if (effect.type === 'interaction') interactions += 1;
        if (effect.type === 'clear-files') files.clear();
        if (effect.type === 'delete-file') {
          files.delete(effect.fileUri);
          files.delete(`${effect.fileUri}.part`);
        }
        if (effect.type === 'show-failed') shown += 1;
      }
      expect(files.size).toBeLessThanOrEqual(1);
    };
    outcomes.forEach((outcome, i) => {
      const before = { interactions, shown };
      apply({ type: 'tapped', snapshot });
      apply({ type: 'tapped', snapshot }); // a double tap is ignored
      const token = state.token;
      const file = `share/${token}.jpg`;
      if (outcome === 'compose-fail') {
        files.add(`${file}.part`);
        apply({ type: 'compose-failed', token, fileUri: file });
      } else {
        files.add(file);
        apply({ type: 'composed', token, fileUri: file });
        if (outcome === 'hand-off-fail') apply({ type: 'hand-off-failed', token });
        else apply({ type: 'handed-off', token, outcome });
      }
      expect(state.token).toBe(i + 1);
      expect(interactions - before.interactions).toBe(1);
      expect(shown - before.shown).toBe(outcome.endsWith('fail') ? 1 : 0);
      expect(files.size).toBe(outcome.endsWith('fail') ? 0 : 1);
    });
    expect(state.failedNotice).toBe(4);
  });
});
