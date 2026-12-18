// The app-wide still session store (004 research §6, contracts/still-screen.md): one in-memory
// StillState outside React, so the image, viewport, classifier and result survive rotation,
// re-mounts and visits to other screens while the process lives (FR-019). Decisions are the core's
// stillReducer; this only holds the state, tells subscribers and hands the effects back.
import type { StillEffect, StillEvent, StillState } from '@facebreak/core';
import { INITIAL_STILL_STATE, stillReducer } from '@facebreak/core';

export interface StillSnapshot {
  readonly state: StillState;
  /** Changes on every state change and every notify (metrics, diagnostics). */
  readonly version: number;
}

export class StillStore {
  private snapshot: StillSnapshot = { state: INITIAL_STILL_STATE, version: 0 };
  private readonly listeners = new Set<() => void>();

  readonly getState = (): StillState => this.snapshot.state;

  readonly getSnapshot = (): StillSnapshot => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Applies one event; subscribers are told before the effects are returned to the caller. */
  apply(event: StillEvent): { readonly before: StillState; readonly after: StillState; readonly effects: readonly StillEffect[] } {
    const before = this.snapshot.state;
    const { state, effects } = stillReducer(before, event);
    if (state !== before) this.publish(state);
    return { before, after: state, effects };
  }

  /** Tells subscribers that something derived from the state (metrics) changed. */
  notify(): void {
    this.publish(this.snapshot.state);
  }

  private publish(state: StillState): void {
    this.snapshot = { state, version: this.snapshot.version + 1 };
    for (const listener of [...this.listeners]) listener();
  }
}
