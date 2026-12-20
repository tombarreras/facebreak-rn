import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createE2eCheck, parseShard, shardFlows } from '../checks/e2e-device.ts';
import type { CommandResult } from '../run-command.ts';
import { fakeContext, result } from '../test-support/fake-context.ts';
import type { FlowRunnerDeps } from './maestro-runner.ts';
import { combineFlows, failingStep, FLOW_TIMEOUT_MS, flowTimeoutMs, MAESTRO_INSTALL_HELP, readMaestroCommands, runFlow } from './maestro-runner.ts';

describe('runFlow', () => {
  function deps(answers: Partial<CommandResult>[]) {
    const calls: { args: readonly string[]; timeoutMs: number }[] = [];
    const recordings: { dir: string; stopped: boolean }[] = [];
    const d: FlowRunnerDeps = {
      maestro: 'maestro',
      run: (_c, args, options) => {
        calls.push({ args, timeoutMs: options.timeoutMs });
        return Promise.resolve(result(answers.shift() ?? {}));
      },
      startRecording: (dir) => {
        const rec = { dir, stopped: false };
        recordings.push(rec);
        return {
          stop: () => {
            rec.stopped = true;
            return Promise.resolve();
          },
        };
      },
    };
    return { d, calls, recordings };
  }

  const platformDir = join('artifacts', 'e2e', 'android');

  it('calls beforeRetry once before the retry, never before the first attempt (010 A-38)', async () => {
    const events: string[] = [];
    const { d } = deps([{ exitCode: 1, output: 'device offline' }, {}]);
    const outcome = await runFlow('e2e/flows/smoke.yaml', platformDir, {
      ...d,
      run: (c, a, o) => {
        events.push('maestro');
        return d.run(c, a, o);
      },
      beforeRetry: () => {
        events.push('beforeRetry');
        return Promise.resolve();
      },
    });
    expect(outcome.status).toBe('flaky');
    expect(events).toEqual(['maestro', 'beforeRetry', 'maestro']);
  });

  it('calls beforeAttempt before every attempt, after beforeRetry (008 A-53)', async () => {
    const events: string[] = [];
    const { d } = deps([{ exitCode: 1, output: 'Assert that id: main-screen is visible... FAILED' }, {}]);
    await runFlow('e2e/flows/smoke.yaml', platformDir, {
      ...d,
      run: (c, a, o) => {
        events.push('maestro');
        return d.run(c, a, o);
      },
      beforeRetry: () => Promise.resolve(void events.push('beforeRetry')),
      beforeAttempt: () => Promise.resolve(void events.push('beforeAttempt')),
    });
    expect(events).toEqual(['beforeAttempt', 'maestro', 'beforeRetry', 'beforeAttempt', 'maestro']);
  });

  it('runs maestro test <flow> --test-output-dir artifacts/e2e/<platform>/<flow>/attempt-<n>/ with a 3-minute limit', async () => {
    const { d, calls, recordings } = deps([{}]);
    const outcome = await runFlow('e2e/flows/smoke.yaml', platformDir, d);
    expect(outcome).toMatchObject({ flow: 'smoke', status: 'pass', attempts: 1 });
    expect(calls).toEqual([{ args: ['test', 'e2e/flows/smoke.yaml', '--test-output-dir', join(platformDir, 'smoke', 'attempt-1')], timeoutMs: FLOW_TIMEOUT_MS }]);
    expect(FLOW_TIMEOUT_MS).toBe(180_000);
    expect(recordings).toEqual([{ dir: join(platformDir, 'smoke', 'attempt-1'), stopped: true }]);
  });

  it('fails a flow still running at 3 minutes with "timed out after 3m", keeping both recordings', async () => {
    const { d, recordings } = deps([{ exitCode: null, timedOut: true }, { exitCode: null, timedOut: true }]);
    const outcome = await runFlow('e2e/flows/smoke.yaml', platformDir, d);
    expect(outcome).toMatchObject({ status: 'fail', attempts: 2, reason: 'smoke.yaml: timed out after 3m' });
    expect(recordings.map((r) => r.stopped)).toEqual([true, true]);
  });

  it('uses the 6-minute iOS ceiling when given, and names it in the timeout reason (FR-016 amended)', async () => {
    const { d, calls } = deps([{ exitCode: null, timedOut: true }, { exitCode: null, timedOut: true }]);
    const outcome = await runFlow('e2e/flows/smoke.yaml', platformDir, { ...d, timeoutMs: flowTimeoutMs('ios') });
    expect(calls.map((c) => c.timeoutMs)).toEqual([360_000, 360_000]);
    expect(outcome.reason).toBe('smoke.yaml: timed out after 6m');
    expect(flowTimeoutMs('android')).toBe(FLOW_TIMEOUT_MS);
  });

  it('reports a failure followed by a pass on the one retry as flaky with attempts 2', async () => {
    const { d, calls } = deps([{ exitCode: 1, output: '❌ Assert that id: main-screen is visible' }, {}]);
    const outcome = await runFlow('e2e/flows/smoke.yaml', platformDir, d);
    expect(outcome).toMatchObject({ status: 'flaky', attempts: 2, reason: 'smoke.yaml passed on retry 2/2' });
    expect(calls[1]?.args).toContain(join(platformDir, 'smoke', 'attempt-2'));
  });

  it('marks a failure as deviceLost only when every attempt lost the device (005 A-37)', async () => {
    const lost = await runFlow('e2e/flows/smoke.yaml', platformDir, deps([{ exitCode: 1, output: 'device offline' }, { exitCode: 1, output: 'x' }]).d);
    expect(lost).toMatchObject({ status: 'fail', attempts: 2 });
    expect(lost.deviceLost).toBeUndefined();
    const fromCommands = await runFlow('e2e/flows/smoke.yaml', platformDir, {
      ...deps([{ exitCode: 1, output: 'Launch app...' }, { exitCode: 1, output: 'Launch app...' }]).d,
      readCommands: () => [{ status: 'FAILED', error: { message: 'Command failed (host:transport:emulator-5554): device offline' } }],
    });
    expect(fromCommands).toMatchObject({ status: 'fail', attempts: 2, deviceLost: true });
    const timedOut = await runFlow('e2e/flows/smoke.yaml', platformDir, deps([{ exitCode: null, timedOut: true, output: 'device offline' }, { exitCode: 1, output: 'device offline' }]).d);
    expect(timedOut.deviceLost).toBeUndefined();
  });

  it('numbers attempts from firstAttempt and runs the given count', async () => {
    const { d, calls } = deps([{}]);
    const outcome = await runFlow('e2e/flows/smoke.yaml', platformDir, { ...d, firstAttempt: 3, attempts: 1 });
    expect(outcome).toMatchObject({ status: 'flaky', attempts: 3 });
    expect(calls[0]?.args.at(-1)).toBe(join(platformDir, 'smoke', 'attempt-3'));
  });

  it('fails after two failures, naming the failing step', async () => {
    const out = 'Launch app "com.thomasjbarrerasconsulting.faces.test"... COMPLETED\n❌ Assert that id: no-such-screen is visible... FAILED\n';
    const { d } = deps([{ exitCode: 1, output: out }, { exitCode: 1, output: out }]);
    const outcome = await runFlow('e2e/flows/smoke.yaml', platformDir, d);
    expect(outcome).toMatchObject({ status: 'fail', attempts: 2, reason: 'smoke.yaml: Assert that id: no-such-screen is visible... FAILED' });
  });

  it('stops the recording even when maestro throws', async () => {
    const { d, recordings } = deps([]);
    const failing = { ...d, run: () => Promise.reject(new Error('spawn failed')) };
    await expect(runFlow('e2e/flows/smoke.yaml', platformDir, failing)).rejects.toThrow('spawn failed');
    expect(recordings[0]?.stopped).toBe(true);
  });
});

describe('runFlow attempt timings (010 R-5, A-12)', () => {
  const platformDir = join('artifacts', 'e2e', 'ios');
  const START = Date.parse('2026-12-01T10:00:00Z');
  const commands = [
    { command: { launchAppCommand: { clearState: true } }, metadata: { timestamp: START + 61_000, duration: 38_000 } },
    { command: { assertConditionCommand: { condition: { visible: { idRegex: 'main-screen' } } } }, metadata: { timestamp: START + 99_000, duration: 40_000 } },
  ];

  function timed(answers: Partial<CommandResult>[], durations: number[], read: (dir: string) => unknown) {
    let clock = START;
    const ends = [...durations];
    let running = false;
    const d: FlowRunnerDeps = {
      maestro: 'maestro',
      run: () => {
        running = true;
        return Promise.resolve(result(answers.shift() ?? {}));
      },
      startRecording: () => ({ stop: () => Promise.resolve() }),
      // Each call after a run returns the attempt's end; the next start follows it.
      now: () => {
        if (running) {
          running = false;
          clock += ends.shift() ?? 0;
        }
        return clock;
      },
      readCommands: read,
    };
    return d;
  }

  it('returns one timing per attempt with start, wall clock, status and phases from commands-*.json', async () => {
    const reads: string[] = [];
    const d = timed([{ exitCode: 1, output: 'FAILED' }, {}], [142_000, 100_000], (dir) => {
      reads.push(dir);
      return dir.endsWith('attempt-1') ? commands : undefined;
    });
    const outcome = await runFlow('e2e/flows/smoke.yaml', platformDir, d);
    expect(outcome.status).toBe('flaky');
    expect(outcome.timings).toEqual([
      { attempt: 1, startedAt: '2026-12-01T10:00:00.000Z', durationMs: 142_000, status: 'fail', phases: { driverMs: 61_000, launchMs: 38_000, coldStartMs: 40_000, restMs: 3_000 } },
      { attempt: 2, startedAt: '2026-12-01T10:02:22.000Z', durationMs: 100_000, status: 'pass' },
    ]);
    expect(reads).toEqual([join(platformDir, 'smoke', 'attempt-1'), join(platformDir, 'smoke', 'attempt-2')]);
  });

  it('records a harness timeout as status timeout', async () => {
    const d = timed([{ exitCode: null, timedOut: true }, { exitCode: null, timedOut: true }], [360_000, 360_000], () => undefined);
    const outcome = await runFlow('e2e/flows/smoke.yaml', platformDir, d);
    expect(outcome.timings.map((t) => [t.status, t.durationMs])).toEqual([
      ['timeout', 360_000],
      ['timeout', 360_000],
    ]);
  });

  it('reads commands-*.json from the attempt folder and omits phases when it is unreadable', () => {
    const dir = mkdtempSync(join(tmpdir(), 'facebreak-maestro-'));
    try {
      expect(readMaestroCommands(dir)).toBeUndefined();
      mkdirSync(join(dir, 'nested'), { recursive: true });
      writeFileSync(join(dir, 'nested', 'commands-(smoke).json'), JSON.stringify(commands));
      expect(readMaestroCommands(dir)).toEqual(commands);
      writeFileSync(join(dir, 'commands-(smoke).json'), '{ not json');
      expect(readMaestroCommands(dir)).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads Maestro 2.12 commands.json at <attempt>/<timestamp>/<flow>/ (010 A-36)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'facebreak-maestro-'));
    try {
      mkdirSync(join(dir, '2026-12-15_165338', 'smoke'), { recursive: true });
      writeFileSync(join(dir, '2026-12-15_165338', 'smoke', 'commands.json'), JSON.stringify(commands));
      expect(readMaestroCommands(dir)).toEqual(commands);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('combineFlows and failingStep', () => {
  it('fails if any flow failed, naming the first; else flaky if any flaky', () => {
    expect(
      combineFlows([
        { flow: 'a', status: 'pass', attempts: 1, dir: 'x/a', timings: [] },
        { flow: 'b', status: 'flaky', attempts: 2, reason: 'b.yaml passed on retry 2/2', dir: 'x/b', timings: [] },
        { flow: 'c', status: 'fail', attempts: 2, reason: 'c.yaml: step', dir: 'x/c', timings: [] },
      ]),
    ).toEqual({ status: 'fail', attempts: 2, reason: 'c.yaml: step', dir: 'x/c' });
    expect(combineFlows([{ flow: 'b', status: 'flaky', attempts: 2, reason: 'r', dir: 'x/b', timings: [] }])).toMatchObject({ status: 'flaky', attempts: 2 });
    expect(combineFlows([{ flow: 'a', status: 'pass', attempts: 1, dir: 'x/a', timings: [] }])).toEqual({ status: 'pass', attempts: 1 });
  });

  it('falls back to the last output line', () => {
    expect(failingStep('line 1\nsomething odd happened\n')).toBe('something odd happened');
  });
});

describe('e2e shards (005 A-40)', () => {
  it('parses k/n and rejects anything else', () => {
    expect(parseShard(undefined)).toBeUndefined();
    expect(parseShard('')).toBeUndefined();
    expect(parseShard('2/2')).toEqual({ index: 2, count: 2 });
    for (const bad of ['0/2', '3/2', '1/0', 'x', '1-2']) expect(() => parseShard(bad)).toThrow(/FACEBREAK_E2E_SHARD/);
  });

  it('splits the flows so every flow runs in exactly one shard', () => {
    const flows = ['a', 'b', 'c', 'd', 'e'];
    expect(shardFlows(flows, { index: 1, count: 2 })).toEqual(['a', 'c', 'e']);
    expect(shardFlows(flows, { index: 2, count: 2 })).toEqual(['b', 'd']);
    expect(shardFlows(flows, undefined)).toEqual(flows);
  });
});

describe('e2e check', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-e2e-'));
    mkdirSync(join(root, 'e2e', 'flows'), { recursive: true });
    writeFileSync(join(root, 'e2e', 'flows', 'smoke.yaml'), 'appId: x\n---\n- launchApp\n');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const driver = { prepare: () => Promise.resolve(), startRecording: () => ({ stop: () => Promise.resolve() }) };

  it('fails with install instructions, not not-run, when Maestro is missing in full mode', async () => {
    const ctx = fakeContext({ id: 'e2e-android', repoRoot: root, answer: ({ args }) => (args[0] === '--version' ? { exitCode: null, spawnError: 'ENOENT' } : {}) });
    const outcome = await createE2eCheck('android', () => driver)(ctx);
    expect(outcome).toEqual({ status: 'fail', reason: MAESTRO_INSTALL_HELP });
  });

  it('runs every flow and makes the first failing flow and step the reason', async () => {
    const ctx = fakeContext({
      id: 'e2e-android',
      repoRoot: root,
      answer: ({ args }) => (args[0] === 'test' ? { exitCode: 1, output: '❌ Assert that id: main-screen is visible... FAILED' } : {}),
    });
    const outcome = await createE2eCheck('android', () => driver)(ctx);
    expect(outcome).toMatchObject({ status: 'fail', attempts: 2, reason: 'smoke.yaml: Assert that id: main-screen is visible... FAILED' });
    expect(outcome.details).toEqual(['artifacts/e2e/android/smoke']);
  });

  it('gives a flow that only lost the device one deferred attempt after the other flows (005 A-37)', async () => {
    writeFileSync(join(root, 'e2e', 'flows', 'zeta.yaml'), 'appId: x\n---\n- launchApp\n');
    const order: string[] = [];
    const ctx = fakeContext({
      id: 'e2e-android',
      repoRoot: root,
      answer: ({ args }) => {
        if (args[0] !== 'test') return {};
        const dir = String(args.at(-1));
        order.push(dir.split(/[\\/]/).slice(-2).join('/'));
        return dir.includes('smoke') && !dir.endsWith('attempt-3') ? { exitCode: 1, output: 'device offline' } : {};
      },
    });
    let recoveries = 0;
    const outcome = await createE2eCheck('android', () => ({ ...driver, beforeRetry: () => Promise.resolve(void recoveries++) }))(ctx);
    expect(order).toEqual(['smoke/attempt-1', 'smoke/attempt-2', 'zeta/attempt-1', 'smoke/attempt-3']);
    expect(recoveries).toBe(2);
    expect(outcome).toMatchObject({ status: 'flaky', attempts: 3, reason: 'smoke.yaml passed on a deferred retry 3 after the device was lost' });
  });

  it('fails a flow whose deferred attempt also fails', async () => {
    const ctx = fakeContext({ id: 'e2e-android', repoRoot: root, answer: ({ args }) => (args[0] === 'test' ? { exitCode: 1, output: 'device offline' } : {}) });
    const outcome = await createE2eCheck('android', () => driver)(ctx);
    expect(outcome).toMatchObject({ status: 'fail', attempts: 3, reason: 'smoke.yaml: device offline' });
  });

  it('runs only its shard of the flows when FACEBREAK_E2E_SHARD is set', async () => {
    writeFileSync(join(root, 'e2e', 'flows', 'zeta.yaml'), 'appId: x\n---\n- launchApp\n');
    const ran: string[] = [];
    const ctx = fakeContext({
      id: 'e2e-android',
      repoRoot: root,
      env: { FACEBREAK_E2E_SHARD: '2/2' },
      answer: ({ args }) => {
        if (args[0] === 'test') ran.push(String(args[1]).split(/[\\/]/).at(-1) ?? '');
        return {};
      },
    });
    const outcome = await createE2eCheck('android', () => driver)(ctx);
    expect(outcome.status).toBe('pass');
    expect(ran).toEqual(['zeta.yaml']);
  });

  it('fails with the device step when preparing the device fails', async () => {
    const ctx = fakeContext({ id: 'e2e-android', repoRoot: root });
    const outcome = await createE2eCheck('android', () => ({ ...driver, prepare: () => Promise.reject(new Error('emulator boot: AVD x did not finish booting within 5m')) }))(ctx);
    expect(outcome).toEqual({ status: 'fail', reason: 'emulator boot: AVD x did not finish booting within 5m' });
  });
});
