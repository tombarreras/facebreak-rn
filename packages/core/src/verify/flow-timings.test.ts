import { describe, expect, it } from '@jest/globals';

import type { TimingsFile } from './flow-timings.ts';
import { allUnder, flowPhases, minutesSeconds, timingsLine } from './flow-timings.ts';

const START = 1_764_600_000_000;
const row = (command: Record<string, unknown>, offsetMs: number, durationMs: number) => ({
  command,
  metadata: { status: 'COMPLETED', timestamp: START + offsetMs, duration: durationMs },
});

const commands = [
  row({ applyConfigurationCommand: { config: { appId: 'x' } } }, 61_000, 5),
  row({ launchAppCommand: { appId: 'x', clearState: true } }, 61_005, 38_000),
  row({ assertConditionCommand: { condition: { visible: { idRegex: 'frame-source-id' } } } }, 99_000, 100),
  row({ assertConditionCommand: { condition: { visible: { idRegex: 'main-screen' } }, timeout: '60000' } }, 99_100, 40_000),
  row({ takeScreenshotCommand: { path: 'smoke-end' } }, 139_100, 900),
];

describe('flowPhases (010 R-5, A-12)', () => {
  it('splits an attempt into driver start-up, launch, cold start and the rest', () => {
    expect(flowPhases(commands, 142_000, START)).toEqual({ driverMs: 61_000, launchMs: 38_000, coldStartMs: 40_000, restMs: 3_000 });
  });

  it('takes the first wait for any element when no wait names main-screen', () => {
    const noMain = commands.filter((_, i) => i !== 3);
    expect(flowPhases(noMain, 142_000, START)?.coldStartMs).toBe(100);
  });

  it('never returns a negative rest', () => {
    expect(flowPhases(commands, 100_000, START)?.restMs).toBe(0);
  });

  it('is undefined for empty or malformed metadata', () => {
    expect(flowPhases([], 1000, START)).toBeUndefined();
    expect(flowPhases(undefined, 1000, START)).toBeUndefined();
    expect(flowPhases({ commands }, 1000, START)).toBeUndefined();
    expect(flowPhases([{ command: { launchAppCommand: {} }, metadata: {} }], 1000, START)).toBeUndefined();
    expect(flowPhases([{ metadata: { timestamp: START } }], 1000, START)).toBeUndefined();
  });
});

const file = (durations: number[][]): TimingsFile => ({
  platform: 'ios',
  limitMs: 360_000,
  flows: durations.map((ds, i) => ({
    flow: `flow-${i}`,
    attempts: ds.map((durationMs, j) => ({ attempt: j + 1, startedAt: '2026-12-01T00:00:00Z', durationMs, status: 'pass' as const })),
  })),
});

describe('allUnder and the summary line', () => {
  it('is true only when every attempt is strictly under the limit', () => {
    expect(allUnder(file([[179_999], [100_000, 120_000]]), 180_000)).toBe(true);
    expect(allUnder(file([[180_000]]), 180_000)).toBe(false);
    expect(allUnder(file([[100_000], [200_000, 100_000]]).flows, 180_000)).toBe(false);
    expect(allUnder(file([]), 180_000)).toBe(true);
  });

  it('formats the step-summary line', () => {
    expect(timingsLine('iOS', file([[142_000], [100_000], [90_000]]))).toBe('iOS flows: 3 flows, 3 attempts, longest 2 min 22 s, all under 3 min: yes');
    expect(timingsLine('Android', file([[200_000, 60_000]]))).toBe('Android flows: 1 flow, 2 attempts, longest 3 min 20 s, all under 3 min: no');
    expect(minutesSeconds(45_400)).toBe('0 min 45 s');
  });
});
