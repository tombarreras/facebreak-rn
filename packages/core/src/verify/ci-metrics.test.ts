import { describe, expect, it } from '@jest/globals';

import type { CountedRun, GhRun } from './ci-metrics.ts';
import { cacheRestore, ccacheHitRate, countedRun, jobMinutes, logSteps, sc005Met, sc005Table, sc007Table, sc007Verdict, us4Table } from './ci-metrics.ts';
import type { TimingsFile } from './flow-timings.ts';

const T = '2026-12-02T10:00:00.0000000Z';
const line = (step: string, text: string) => `android-build\t${step}\t${T} ${text}`;

const restoreLog = (step: string, key: string, outcome: string) =>
  [line(step, `Run actions/cache/restore@55cc8345`), line(step, 'with:'), line(step, `  key: ${key}`), line(step, '  restore-keys: gradle-Linux-'), line(step, outcome)].join('\n');

const ANDROID_LOG = [
  restoreLog('Restore Gradle cache', 'gradle-Linux-abc', 'Cache restored from key: gradle-Linux-abc'),
  restoreLog('Restore ccache', 'ccache-Linux-abc', 'Cache restored from key: ccache-Linux-old'),
  line('Verify (Android build)', 'verify: running build-android...'),
].join('\n');

const IOS_LOG = `ios\tStep summary\t${T} iOS ccache: 900 hits, 100 misses (90.0%), cache restored`;

const job = (name: string, minutes: number, steps: { name: string; conclusion: string }[] = []) => ({
  databaseId: name.length,
  name,
  startedAt: '2026-12-02T10:00:00Z',
  completedAt: new Date(Date.parse('2026-12-02T10:00:00Z') + minutes * 60_000).toISOString(),
  conclusion: 'success',
  steps,
});

const RUN: GhRun = {
  databaseId: 4242,
  createdAt: '2026-12-02T09:59:00Z',
  headSha: 'a'.repeat(40),
  event: 'pull_request',
  conclusion: 'success',
  jobs: [
    job('android-build', 21.5, [
      { name: 'Save Gradle cache', conclusion: 'skipped' },
      { name: 'Save ccache', conclusion: 'skipped' },
    ]),
    job('ios', 27),
  ],
};

const timings = (durations: number[]): TimingsFile => ({
  platform: 'ios',
  limitMs: 360_000,
  flows: durations.map((durationMs, i) => ({
    flow: `flow-${i}`,
    attempts: [{ attempt: 1, startedAt: T, durationMs, status: 'pass', phases: { driverMs: 60_000, launchMs: 30_000, coldStartMs: 40_000, restMs: durationMs - 130_000 } }],
  })),
});

describe('log parsing (010 R-7)', () => {
  it('splits a job log into lines per step without the timestamps', () => {
    const steps = logSteps(ANDROID_LOG);
    expect(steps.get('Restore Gradle cache')).toContain('Cache restored from key: gradle-Linux-abc');
    expect(steps.get('Verify (Android build)')).toEqual(['verify: running build-android...']);
  });

  it('classifies cache restores as exact, prefix or miss', () => {
    const steps = logSteps(ANDROID_LOG);
    expect(cacheRestore(steps.get('Restore Gradle cache') ?? [])).toBe('exact');
    expect(cacheRestore(steps.get('Restore ccache') ?? [])).toBe('prefix');
    expect(cacheRestore(['  key: x', 'Cache not found for input keys: x, gradle-Linux-'])).toBe('miss');
    expect(cacheRestore(['Cache hit for restore-key: y'])).toBe('prefix');
    expect(cacheRestore(['nothing'])).toBe('unknown');
  });

  it('reads the ccache summary line and job durations', () => {
    expect(ccacheHitRate(IOS_LOG)).toEqual({ hits: 900, misses: 100, rate: 90, restored: true });
    expect(ccacheHitRate('no line')).toBeUndefined();
    expect(jobMinutes({ startedAt: '2026-12-02T10:00:00Z', completedAt: '2026-12-02T10:21:30Z' })).toBe(21.5);
    expect(jobMinutes({ startedAt: null, completedAt: null })).toBeUndefined();
  });
});

describe('counted runs and verdicts', () => {
  it('fills Counted run.androidBuild, .ios, .iosFlows and .counted', () => {
    const r = countedRun({ run: RUN, androidBuildLog: ANDROID_LOG, iosLog: IOS_LOG, iosTimings: timings([142_000, 100_000]) });
    expect(r).toMatchObject({
      runId: 4242,
      date: '2026-12-02',
      event: 'pull_request',
      androidBuild: { gradle: 'exact', ccache: 'prefix', savesSkipped: true, minutes: 21.5 },
      ios: { minutes: 27, hitRate: 90, under30: true },
      iosFlows: { longestS: 142, allUnder3: true },
      counted: true,
    });
    expect(sc005Met(r)).toBe(true);
  });

  it('does not count unreadable or cancelled runs, and lists why', () => {
    const unreadable = countedRun({ run: RUN });
    expect(unreadable.counted).toBe(false);
    expect(unreadable.note).toContain('android-build unreadable');
    const cancelled = countedRun({ run: { ...RUN, conclusion: 'cancelled' }, androidBuildLog: ANDROID_LOG, iosLog: IOS_LOG });
    expect(cancelled).toMatchObject({ counted: false, note: expect.stringContaining('cancelled') as unknown });
  });

  it('counts a run GitHub marks cancelled because the iOS job timed out, if the gate still ran (010 A-45)', () => {
    const iosTimeout = { ...job('ios', 46, [{ name: 'Verify (iOS device checks)', conclusion: 'cancelled' }]), conclusion: 'cancelled' };
    const gate = (conclusion: string) => ({ ...job('gate', 0.3, [{ name: 'Decide', conclusion }]), conclusion });
    const timedOut = countedRun({ run: { ...RUN, conclusion: 'cancelled', jobs: [RUN.jobs[0]!, iosTimeout, gate('failure')] }, androidBuildLog: ANDROID_LOG });
    expect(timedOut).toMatchObject({ counted: true, ios: { outcome: 'timeout' } });
    // A newer push cancels the gate too: not a full run.
    const pushed = countedRun({ run: { ...RUN, conclusion: 'cancelled', jobs: [RUN.jobs[0]!, iosTimeout, gate('cancelled')] }, androidBuildLog: ANDROID_LOG });
    expect(pushed).toMatchObject({ counted: false, note: expect.stringContaining('cancelled by a newer push') as unknown });
  });

  it('reads the restores from the key lines when gh labels every step UNKNOWN STEP (010 A-47)', () => {
    const unknown = ANDROID_LOG.split('\n')
      .map((l) => l.replace(/\t(Restore Gradle cache|Restore ccache|Verify \(Android build\))\t/, '\tUNKNOWN STEP\t'))
      .join('\n');
    const run = countedRun({ run: RUN, androidBuildLog: unknown });
    expect(run.androidBuild).toMatchObject({ gradle: 'exact', ccache: 'prefix' });
  });

  it('SC-005 fails a run with a save step or a miss', () => {
    const saved = countedRun({ run: { ...RUN, jobs: [job('android-build', 20, [{ name: 'Save Gradle cache', conclusion: 'success' }]), job('ios', 20)] }, androidBuildLog: ANDROID_LOG });
    expect(sc005Met(saved)).toBe(false);
    const miss = countedRun({ run: RUN, androidBuildLog: restoreLog('Restore Gradle cache', 'k', 'Cache not found for input keys: k') });
    expect(miss.androidBuild?.gradle).toBe('miss');
    expect(sc005Met(miss)).toBe(false);
  });

  const runWithIos = (minutes: number, outcome: 'finished' | 'timeout' | 'no-runner' = 'finished'): CountedRun => ({
    runId: minutes,
    date: '2026-12-02',
    headSha: 'a',
    event: 'pull_request',
    ios: { minutes, under30: minutes < 30, outcome },
    counted: true,
  });

  it('SC-007 (amended 2026-12-16): met when at least 80% of iOS jobs that got a runner finish within the limit', () => {
    const eight = [...Array.from({ length: 8 }, () => runWithIos(38)), runWithIos(45, 'timeout'), runWithIos(45, 'timeout')];
    expect(sc007Verdict(eight)).toMatchObject({ within: 8, counted: 10, noRunner: 0, met: true, text: '8 of 10 iOS jobs within the 45-minute limit: met' });
    const seven = [...Array.from({ length: 7 }, () => runWithIos(38)), ...Array.from({ length: 3 }, () => runWithIos(45, 'timeout'))];
    expect(sc007Verdict(seven).met).toBe(false);
    // A job that never got a macOS runner is listed and not counted.
    const withQueue = [...eight.slice(0, 9), runWithIos(15, 'no-runner')];
    expect(sc007Verdict(withQueue)).toMatchObject({ within: 8, counted: 9, noRunner: 1, met: true, text: '8 of 9 iOS jobs within the 45-minute limit (1 without a macOS runner, not counted): met' });
    // Unreadable runs are listed but not counted.
    expect(sc007Verdict([...eight.slice(0, 9), { ...runWithIos(25), counted: false }]).counted).toBe(9);
  });

  it('tells a finished iOS job from a timeout and from one that never got a runner', () => {
    const ios = (conclusion: string, steps: { name: string; conclusion: string }[]) => ({ ...job('ios', 15, steps), conclusion });
    const outcome = (j: ReturnType<typeof ios>) => countedRun({ run: { ...RUN, jobs: [RUN.jobs[0]!, j] }, androidBuildLog: ANDROID_LOG }).ios?.outcome;
    expect(outcome(ios('failure', [{ name: 'Verify', conclusion: 'failure' }]))).toBe('finished');
    expect(outcome(ios('cancelled', [{ name: 'Verify', conclusion: 'cancelled' }]))).toBe('timeout');
    expect(outcome(ios('cancelled', []))).toBe('no-runner');
  });

  it('renders the SC-005, SC-007 and US4 tables', () => {
    const r = countedRun({ run: RUN, androidBuildLog: ANDROID_LOG, iosLog: IOS_LOG, iosTimings: timings([142_000]) });
    const bad = countedRun({ run: { ...RUN, databaseId: 7 } });
    expect(sc005Table([r, bad])).toContain('| 4242 | 2026-12-02 | exact | prefix | yes | 21.5 | yes |');
    expect(sc005Table([r, bad])).toContain('| 7 | 2026-12-02 | unreadable |');
    expect(sc005Table([r])).toContain('SC-005: 1 of 1 counted runs restored both caches from main with no save step: met');
    expect(sc007Table([r])).toContain('| 4242 | 2026-12-02 | 27 | 90% | yes | finished |');
    expect(sc007Table([r])).toContain('SC-007: 1 of 1 iOS jobs within the 45-minute limit: met');
    expect(us4Table([r])).toContain('| 4242 | flow-0 | 1 | 142 | driver 60 s, launch 30 s, cold start 40 s, rest 12 s |');
    expect(us4Table([r])).toContain('US4 over 1 counted runs: every attempt under 3 minutes: yes');
  });
});
