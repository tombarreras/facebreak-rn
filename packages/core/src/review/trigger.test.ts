import { describe, expect, it, jest } from '@jest/globals';

import { INTERACTION_KINDS, parseStoredTime, REVIEW_FIRST_LAUNCH_KEY, REVIEW_LAST_REQUEST_KEY, REVIEW_STREAK, ReviewTrigger, SYSTEM_CLOCK } from './trigger.ts';

const MIN = 60_000;
const T0 = 1_000_000_000_000;

/** A store that keeps what was written, so a later "cold start" reads it back. */
function harness(options: { snapshot?: Record<string, string>; enabled?: boolean; now?: number } = {}) {
  const stored: Record<string, string> = { ...(options.snapshot ?? {}) };
  let now = options.now ?? T0;
  let enabled = options.enabled ?? true;
  const writes: { key: string; value: string }[] = [];
  const writer = {
    write: jest.fn((key: string, value: string) => {
      writes.push({ key, value });
      stored[key] = value;
      return Promise.resolve();
    }),
  };
  const clock = { now: () => now };
  const make = () => new ReviewTrigger({ clock, snapshot: { ...stored }, writer, enabled: () => enabled });
  return {
    stored,
    writes,
    make,
    advance: (ms: number) => {
      now += ms;
    },
    setNow: (ms: number) => {
      now = ms;
    },
    setEnabled: (on: boolean) => {
      enabled = on;
    },
  };
}

/** A trigger whose first launch was `firstAgoMin` ago and whose session started `startAgoMin` ago. */
function ready(firstAgoMin = 120, startAgoMin = 10, extra: Record<string, string> = {}) {
  const h = harness({ snapshot: { [REVIEW_FIRST_LAUNCH_KEY]: String(T0 - firstAgoMin * MIN), ...extra } });
  const trigger = h.make();
  trigger.sessionStarted(T0 - startAgoMin * MIN);
  return { ...h, trigger };
}

const changes = (trigger: ReviewTrigger, n: number) => Array.from({ length: n }, () => trigger.classifierChanged().request);

describe('ReviewTrigger (spec US7; FR-070 to FR-073)', () => {
  it('AC1: six changes in a row with every rule met → one request, and the streak restarts', () => {
    const { trigger, stored } = ready();
    expect(changes(trigger, 6)).toEqual([false, false, false, false, false, true]);
    expect(trigger.streak).toBe(0);
    expect(stored[REVIEW_LAST_REQUEST_KEY]).toBe(String(T0));
    expect(changes(trigger, 6)).toEqual([false, false, false, false, false, false]);
  });

  it('AC2: five changes, Share, one change → streak 1, no request', () => {
    const { trigger } = ready();
    changes(trigger, 5);
    trigger.otherInteraction('share');
    expect(trigger.classifierChanged()).toEqual({ request: false });
    expect(trigger.streak).toBe(1);
  });

  it('AC3: 59 minutes since the first launch → no request; 60 → a request (inclusive)', () => {
    expect(changes(ready(59).trigger, 6).at(-1)).toBe(false);
    expect(changes(ready(60).trigger, 6).at(-1)).toBe(true);
  });

  it('AC4: 4 minutes since start → no request; 5 → a request (inclusive)', () => {
    expect(changes(ready(120, 4).trigger, 6).at(-1)).toBe(false);
    expect(changes(ready(120, 5).trigger, 6).at(-1)).toBe(true);
  });

  it('AC5: a request 30 minutes ago in an earlier session blocks; 60 minutes allows (new trigger from the written snapshot)', () => {
    const h = harness({ snapshot: { [REVIEW_FIRST_LAUNCH_KEY]: String(T0 - 300 * MIN) } });
    const first = h.make();
    first.sessionStarted(T0 - 10 * MIN);
    expect(changes(first, 6).at(-1)).toBe(true);
    // A cold start 30 minutes later, ten minutes into the session.
    h.advance(30 * MIN);
    const second = h.make();
    second.sessionStarted(T0 + 20 * MIN);
    expect(changes(second, 6).at(-1)).toBe(false);
    // Another cold start 60 minutes after the request.
    h.advance(30 * MIN);
    const third = h.make();
    third.sessionStarted(T0 + 50 * MIN);
    expect(changes(third, 6).at(-1)).toBe(true);
  });

  it('AC5 in the same session: 30 minutes after a request blocks, 60 allows', () => {
    const h = ready();
    expect(changes(h.trigger, 6).at(-1)).toBe(true);
    h.advance(30 * MIN);
    expect(changes(h.trigger, 6).at(-1)).toBe(false);
    h.advance(30 * MIN);
    expect(h.trigger.classifierChanged()).toEqual({ request: true });
  });

  it('AC6: In-app review off → never a request', () => {
    const h = ready();
    h.setEnabled(false);
    expect(changes(h.trigger, 20).some(Boolean)).toBe(false);
    expect(h.stored[REVIEW_LAST_REQUEST_KEY]).toBeUndefined();
  });

  it('the enabled flag is read at evaluation time, and a throwing reader counts as off', () => {
    const h = ready();
    h.setEnabled(false);
    changes(h.trigger, 6);
    h.setEnabled(true);
    expect(h.trigger.classifierChanged()).toEqual({ request: true });
    const throwing = new ReviewTrigger({
      clock: { now: () => T0 },
      snapshot: { [REVIEW_FIRST_LAUNCH_KEY]: String(T0 - 120 * MIN) },
      writer: { write: () => Promise.resolve() },
      enabled: () => {
        throw new Error('settings unreadable');
      },
    });
    throwing.sessionStarted(T0 - 10 * MIN);
    expect(changes(throwing, 6).at(-1)).toBe(false);
  });

  it('AC7 (A-1): the streak reached 6 at 4 minutes; the 7th and 8th change after the 5-minute mark request once', () => {
    const h = ready(120, 0);
    h.advance(4 * MIN);
    expect(changes(h.trigger, 6).at(-1)).toBe(false);
    expect(h.trigger.streak).toBe(REVIEW_STREAK);
    expect(h.trigger.classifierChanged()).toEqual({ request: false });
    h.advance(1 * MIN);
    expect(h.trigger.classifierChanged()).toEqual({ request: true });
    expect(h.trigger.classifierChanged()).toEqual({ request: false });
  });

  it('AC8 (A-2): backgrounding has no event; a streak of 4 plus 2 → 6 and a request', () => {
    const { trigger } = ready();
    changes(trigger, 4);
    // Background and foreground: nothing is called on the trigger.
    expect(changes(trigger, 2)).toEqual([false, true]);
  });

  it.each(INTERACTION_KINDS.map((k) => [k]))('%s resets the streak', (kind) => {
    const { trigger } = ready();
    changes(trigger, 5);
    trigger.otherInteraction(kind);
    expect(trigger.streak).toBe(0);
  });

  it('the streak never exceeds 6', () => {
    const { trigger, setEnabled } = ready(10);
    setEnabled(true);
    changes(trigger, 20);
    expect(trigger.streak).toBe(REVIEW_STREAK);
  });

  it('a new session starts the streak at 0', () => {
    const h = ready(10);
    changes(h.trigger, 4);
    h.trigger.sessionStarted();
    expect(h.trigger.streak).toBe(0);
  });

  it('notifies subscribers on every streak change, and unsubscribes', () => {
    const { trigger } = ready();
    const listener = jest.fn();
    const off = trigger.subscribe(listener);
    trigger.classifierChanged();
    trigger.otherInteraction('button');
    trigger.otherInteraction('button');
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    trigger.classifierChanged();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('ReviewTrigger stored times', () => {
  it('the first launch is recorded once, at the first session', () => {
    const h = harness();
    h.make().sessionStarted();
    expect(h.writes).toEqual([{ key: REVIEW_FIRST_LAUNCH_KEY, value: String(T0) }]);
    h.advance(10 * MIN);
    h.make().sessionStarted();
    expect(h.writes).toHaveLength(1);
  });

  it('a first session never requests within the hour', () => {
    const h = harness();
    const trigger = h.make();
    trigger.sessionStarted();
    h.advance(59 * MIN);
    expect(changes(trigger, 6).at(-1)).toBe(false);
    h.advance(1 * MIN);
    expect(trigger.classifierChanged()).toEqual({ request: true });
  });

  it.each([['garbage'], [''], ['-5'], ['1.5'], ['1e12'], ['99999999999999999']])('a corrupt first launch %j is treated as missing (first launch = now)', (value) => {
    const h = harness({ snapshot: { [REVIEW_FIRST_LAUNCH_KEY]: value } });
    const trigger = h.make();
    trigger.sessionStarted(T0 - 10 * MIN);
    expect(h.stored[REVIEW_FIRST_LAUNCH_KEY]).toBe(String(T0));
    expect(changes(trigger, 6).at(-1)).toBe(false);
  });

  it('a corrupt last request is treated as missing', () => {
    const { trigger } = ready(120, 10, { [REVIEW_LAST_REQUEST_KEY]: 'x' });
    expect(changes(trigger, 6).at(-1)).toBe(true);
  });

  it('A-12: a future first launch and last request are clamped to now and written back', () => {
    const h = harness({ snapshot: { [REVIEW_FIRST_LAUNCH_KEY]: String(T0 + 500 * MIN), [REVIEW_LAST_REQUEST_KEY]: String(T0 + 900 * MIN) } });
    const trigger = h.make();
    trigger.sessionStarted(T0 - 10 * MIN);
    expect(h.stored[REVIEW_FIRST_LAUNCH_KEY]).toBe(String(T0));
    expect(h.stored[REVIEW_LAST_REQUEST_KEY]).toBe(String(T0));
    // Never early: the hour is measured from now.
    expect(changes(trigger, 6).at(-1)).toBe(false);
    // Never blocked forever.
    h.advance(60 * MIN);
    expect(trigger.classifierChanged()).toEqual({ request: true });
  });

  it('a failed or throwing write is ignored', () => {
    const rejecting = new ReviewTrigger({ clock: { now: () => T0 }, snapshot: {}, writer: { write: () => Promise.reject(new Error('disk')) }, enabled: () => true });
    expect(() => rejecting.sessionStarted()).not.toThrow();
    const throwing = new ReviewTrigger({
      clock: { now: () => T0 },
      snapshot: {},
      writer: {
        write: () => {
          throw new Error('sync');
        },
      },
      enabled: () => true,
    });
    expect(() => throwing.sessionStarted()).not.toThrow();
  });

  it('parseStoredTime accepts decimal epoch milliseconds only', () => {
    expect(parseStoredTime('1700000000000')).toBe(1_700_000_000_000);
    expect(parseStoredTime(' 12 ')).toBe(12);
    expect(parseStoredTime(undefined)).toBeNull();
    expect(parseStoredTime('abc')).toBeNull();
  });

  it('SYSTEM_CLOCK is Date.now', () => {
    const before = Date.now();
    const now = SYSTEM_CLOCK.now();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });
});
