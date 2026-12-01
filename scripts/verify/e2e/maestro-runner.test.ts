import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createE2eCheck } from '../checks/e2e-device.ts';
import type { CommandResult } from '../run-command.ts';
import { fakeContext, result } from '../test-support/fake-context.ts';
import type { FlowRunnerDeps } from './maestro-runner.ts';
import { combineFlows, failingStep, FLOW_TIMEOUT_MS, flowTimeoutMs, MAESTRO_INSTALL_HELP, runFlow } from './maestro-runner.ts';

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

describe('combineFlows and failingStep', () => {
  it('fails if any flow failed, naming the first; else flaky if any flaky', () => {
    expect(
      combineFlows([
        { flow: 'a', status: 'pass', attempts: 1, dir: 'x/a' },
        { flow: 'b', status: 'flaky', attempts: 2, reason: 'b.yaml passed on retry 2/2', dir: 'x/b' },
        { flow: 'c', status: 'fail', attempts: 2, reason: 'c.yaml: step', dir: 'x/c' },
      ]),
    ).toEqual({ status: 'fail', attempts: 2, reason: 'c.yaml: step', dir: 'x/c' });
    expect(combineFlows([{ flow: 'b', status: 'flaky', attempts: 2, reason: 'r', dir: 'x/b' }])).toMatchObject({ status: 'flaky', attempts: 2 });
    expect(combineFlows([{ flow: 'a', status: 'pass', attempts: 1, dir: 'x/a' }])).toEqual({ status: 'pass', attempts: 1 });
  });

  it('falls back to the last output line', () => {
    expect(failingStep('line 1\nsomething odd happened\n')).toBe('something odd happened');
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

  it('fails with the device step when preparing the device fails', async () => {
    const ctx = fakeContext({ id: 'e2e-android', repoRoot: root });
    const outcome = await createE2eCheck('android', () => ({ ...driver, prepare: () => Promise.reject(new Error('emulator boot: AVD x did not finish booting within 5m')) }))(ctx);
    expect(outcome).toEqual({ status: 'fail', reason: 'emulator boot: AVD x did not finish booting within 5m' });
  });
});
