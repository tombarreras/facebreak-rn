import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CiJob, TimingsFile } from '@facebreak/core';

import { fakeContext } from '../test-support/fake-context.ts';
import type { E2eDriver } from './e2e-device.ts';
import { flowTimeoutMs } from '../e2e/maestro-runner.ts';
import { createE2e16kbCheck, createE2eCheck, createIosE2eCheck, flowTags, iosFlowOrder, parseDeviceSetup } from './e2e-device.ts';
import type { DeviceSetup } from './e2e-device.ts';

const TAGGED = 'appId: com.thomasjbarrerasconsulting.faces.test\nname: smoke\ntags:\n  - 16kb\n---\n- launchApp\n';
const UNTAGGED = 'appId: com.thomasjbarrerasconsulting.faces.test\nname: other\n---\n- launchApp\n';

describe('e2e-android-16kb (009 contracts/native-16kb.md)', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-e2e16-'));
    mkdirSync(join(root, 'e2e', 'flows'), { recursive: true });
    writeFileSync(join(root, 'e2e', 'flows', 'smoke.yaml'), TAGGED);
    writeFileSync(join(root, 'e2e', 'flows', 'other.yaml'), UNTAGGED);
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const driver = (pageSize: number | undefined): E2eDriver => ({
    prepare: () => Promise.resolve(),
    startRecording: () => ({ stop: () => Promise.resolve() }),
    pageSize: () => Promise.resolve(pageSize),
  });

  function context(env: NodeJS.ProcessEnv = {}, job?: CiJob) {
    return fakeContext({ id: 'e2e-android-16kb', repoRoot: root, env, ...(job ? { job } : {}) });
  }

  it('runs only the flows tagged 16kb, with --include-tags 16kb, into artifacts/e2e/android-16kb/<flow>/', async () => {
    const ctx = context();
    const outcome = await createE2e16kbCheck(() => driver(16384))(ctx);
    expect(outcome.status).toBe('pass');
    const tests = ctx.commands.filter((c) => c.args[0] === 'test');
    expect(tests).toHaveLength(1);
    expect(tests[0]?.args).toEqual([
      'test',
      join(root, 'e2e', 'flows', 'smoke.yaml'),
      '--include-tags',
      '16kb',
      '--test-output-dir',
      join(root, 'artifacts', 'e2e', 'android-16kb', 'smoke', 'attempt-1'),
    ]);
  });

  it('locally, a 4 KB device is not-run with the page size in the reason', async () => {
    const outcome = await createE2e16kbCheck(() => driver(4096))(context());
    expect(outcome).toEqual({ status: 'not-run', reason: 'no 16 KB-page device (getconf PAGE_SIZE = 4096)' });
  });

  it('in CI with --job android-16kb, a wrong page size is a failure', async () => {
    const outcome = await createE2e16kbCheck(() => driver(4096))(context({ CI: 'true' }, 'android-16kb'));
    expect(outcome).toEqual({ status: 'fail', reason: 'no 16 KB-page device (getconf PAGE_SIZE = 4096)' });
  });

  it('an unreadable page size is never a pass', async () => {
    const outcome = await createE2e16kbCheck(() => driver(undefined))(context({ CI: 'true' }, 'android-16kb'));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toBe('no 16 KB-page device (getconf PAGE_SIZE = unreadable)');
  });

  it('fails when no flow is tagged 16kb', async () => {
    writeFileSync(join(root, 'e2e', 'flows', 'smoke.yaml'), UNTAGGED);
    const outcome = await createE2e16kbCheck(() => driver(16384))(context());
    expect(outcome).toEqual({ status: 'fail', reason: 'no flows tagged 16kb' });
  });

  it('reads the tags of a flow', () => {
    expect(flowTags(join(root, 'e2e', 'flows', 'smoke.yaml'))).toEqual(['16kb']);
    expect(flowTags(join(root, 'e2e', 'flows', 'other.yaml'))).toEqual([]);
  });
});

describe('e2e-ios (001 FR-015 as amended, 010 A-52)', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-e2e-ios-'));
    mkdirSync(join(root, 'e2e', 'flows'), { recursive: true });
    writeFileSync(join(root, 'e2e', 'flows', 'smoke.yaml'), TAGGED.replace('- 16kb', '- 16kb\n  - ios'));
    writeFileSync(join(root, 'e2e', 'flows', 'other.yaml'), UNTAGGED);
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });
  const driver: E2eDriver = { prepare: () => Promise.resolve(), startRecording: () => ({ stop: () => Promise.resolve() }) };

  it('runs only the flows tagged ios, into artifacts/e2e/ios/<flow>/', async () => {
    const ctx = fakeContext({ id: 'e2e-ios', repoRoot: root });
    expect((await createIosE2eCheck(() => driver)(ctx)).status).toBe('pass');
    const tests = ctx.commands.filter((c) => c.args[0] === 'test');
    expect(tests.map((c) => c.args)).toEqual([
      ['test', join(root, 'e2e', 'flows', 'smoke.yaml'), '--include-tags', 'ios', '--test-output-dir', join(root, 'artifacts', 'e2e', 'ios', 'smoke', 'attempt-1')],
    ]);
  });

  it('runs smoke first and flows that change device settings last (010 A-53)', () => {
    const dir = join(root, 'e2e', 'flows');
    writeFileSync(join(dir, 'a-setup.yaml'), `# device-setup: app-locales=he\n${UNTAGGED}`);
    const flows = ['a-setup', 'other', 'smoke'].map((n) => join(dir, `${n}.yaml`));
    expect(iosFlowOrder(flows)).toEqual(['smoke', 'other', 'a-setup'].map((n) => join(dir, `${n}.yaml`)));
  });

  it('records each finished flow in progress.json before the next one starts (010 A-53)', async () => {
    writeFileSync(join(root, 'e2e', 'flows', 'other.yaml'), UNTAGGED.replace('---', 'tags:\n  - ios\n---'));
    const file = join(root, 'artifacts', 'e2e', 'ios', 'progress.json');
    const seen: unknown[] = [];
    const ctx = fakeContext({
      id: 'e2e-ios',
      repoRoot: root,
      answer: ({ args }) => {
        if (args[0] !== 'test') return {};
        seen.push(JSON.parse(readFileSync(file, 'utf8')));
        return args[1]?.endsWith('smoke.yaml') ? { exitCode: 1, output: 'IOSDriverTimeoutException: iOS driver not ready in time\n\tat x' } : {};
      },
    });
    const outcome = await createIosE2eCheck(() => driver)(ctx);
    const smoke = { flow: 'smoke', status: 'fail', reason: "smoke.yaml: Maestro's iOS driver did not start in time" };
    expect(seen).toEqual([{ flows: [] }, { flows: [] }, { flows: [smoke] }]);
    expect(outcome).toMatchObject({ status: 'fail', reason: smoke.reason });
  });

  it('fails when no flow is tagged ios', async () => {
    writeFileSync(join(root, 'e2e', 'flows', 'smoke.yaml'), TAGGED);
    const outcome = await createIosE2eCheck(() => driver)(fakeContext({ id: 'e2e-ios', repoRoot: root }));
    expect(outcome).toEqual({ status: 'fail', reason: 'no flows tagged ios' });
  });
});

describe('timings.json (010 contracts/flow-timings.md)', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-e2e-timings-'));
    mkdirSync(join(root, 'e2e', 'flows'), { recursive: true });
    writeFileSync(join(root, 'e2e', 'flows', 'smoke.yaml'), TAGGED);
    writeFileSync(join(root, 'e2e', 'flows', 'other.yaml'), UNTAGGED);
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const driver: E2eDriver = { prepare: () => Promise.resolve(), startRecording: () => ({ stop: () => Promise.resolve() }) };

  it('writes artifacts/e2e/<dir>/timings.json with the platform, its ceiling and every attempt of every flow', async () => {
    let call = 0;
    // other.yaml fails once, then passes; smoke.yaml passes.
    const ctx = fakeContext({ id: 'e2e-ios', repoRoot: root, answer: ({ args }) => (args[0] === 'test' && call++ === 0 ? { exitCode: 1, output: 'FAILED' } : {}) });
    const outcome = await createE2eCheck('ios', () => driver)(ctx);
    expect(outcome.status).toBe('flaky');
    const timings = JSON.parse(readFileSync(join(root, 'artifacts', 'e2e', 'ios', 'timings.json'), 'utf8')) as TimingsFile;
    expect(timings.platform).toBe('ios');
    expect(timings.limitMs).toBe(flowTimeoutMs('ios'));
    expect(timings.flows.map((f) => [f.flow, f.attempts.map((a) => [a.attempt, a.status])])).toEqual([
      ['other', [[1, 'fail'], [2, 'pass']]],
      ['smoke', [[1, 'pass']]],
    ]);
    for (const a of timings.flows.flatMap((f) => f.attempts)) {
      expect(Number.isNaN(Date.parse(a.startedAt))).toBe(false);
      expect(a.durationMs).toBeGreaterThanOrEqual(0);
    }
  });

  it('on iOS passes --no-reinstall-driver to every flow after the first, never on Android (010 R-5 option a)', async () => {
    const ios = fakeContext({ id: 'e2e-ios', repoRoot: root });
    await createE2eCheck('ios', () => driver)(ios);
    const iosTests = ios.commands.filter((c) => c.args[0] === 'test');
    expect(iosTests.map((c) => c.args.includes('--no-reinstall-driver'))).toEqual([false, true]);
    const android = fakeContext({ id: 'e2e-android', repoRoot: root });
    await createE2eCheck('android', () => driver)(android);
    expect(android.commands.filter((c) => c.args[0] === 'test').some((c) => c.args.includes('--no-reinstall-driver'))).toBe(false);
  });

  it('uses the dirName and the Android ceiling for the 16 KB lane', async () => {
    const ctx = fakeContext({ id: 'e2e-android-16kb', repoRoot: root });
    await createE2e16kbCheck(() => ({ ...driver, pageSize: () => Promise.resolve(16384) }))(ctx);
    const timings = JSON.parse(readFileSync(join(root, 'artifacts', 'e2e', 'android-16kb', 'timings.json'), 'utf8')) as TimingsFile;
    expect(timings).toMatchObject({ platform: 'android', limitMs: flowTimeoutMs('android') });
    expect(timings.flows.map((f) => f.flow)).toEqual(['smoke']);
  });
});

describe('flow device setup (008 T093)', () => {
  it('parses the app-locales header and rejects unknown keys or bad tags', () => {
    expect(parseDeviceSetup('appId: x\n---\n- launchApp\n')).toBeUndefined();
    expect(parseDeviceSetup('# device-setup: app-locales=he\nappId: x\n')).toEqual({ appLocales: ['he'] });
    expect(parseDeviceSetup('# device-setup: app-locales=he,en-US\n')).toEqual({ appLocales: ['he', 'en-US'] });
    expect(() => parseDeviceSetup('# device-setup: night=yes\n')).toThrow(/unknown key "night"/);
    expect(() => parseDeviceSetup('# device-setup: app-locales=\n')).toThrow(/needs locale tags/);
    expect(() => parseDeviceSetup('# device-setup: app-locales=he;rm\n')).toThrow(/needs locale tags/);
    expect(() => parseDeviceSetup('# device-setup:\n')).toThrow(/names no setting/);
  });

  it('applies the setup before its flow and resets it after, even when the flow fails; other flows get none', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facebreak-e2e-setup-'));
    try {
      mkdirSync(join(root, 'e2e', 'flows'), { recursive: true });
      writeFileSync(join(root, 'e2e', 'flows', 'a-hebrew.yaml'), `# device-setup: app-locales=he\n${UNTAGGED}`);
      writeFileSync(join(root, 'e2e', 'flows', 'b-plain.yaml'), UNTAGGED);
      const events: string[] = [];
      const driver: E2eDriver = {
        prepare: () => Promise.resolve(),
        startRecording: () => ({ stop: () => Promise.resolve() }),
        applyDeviceSetup: (s: DeviceSetup) => {
          events.push(`apply ${s.appLocales?.join(',') ?? ''}`);
          return Promise.resolve();
        },
        resetDeviceSetup: () => {
          events.push('reset');
          return Promise.resolve();
        },
      };
      const ctx = fakeContext({
        id: 'e2e-android',
        repoRoot: root,
        answer: ({ args }) => {
          if (args[0] !== 'test') return {};
          events.push(`run ${args.find((a) => a.endsWith('.yaml'))?.replace(/^.*[\\/]/, '') ?? '?'}`);
          return args.some((a) => a.endsWith('a-hebrew.yaml')) ? { exitCode: 1, output: 'FAILED' } : {};
        },
      });
      await createE2eCheck('android', () => driver)(ctx);
      const firstReset = events.indexOf('reset');
      expect(events[0]).toBe('apply he');
      expect(events.slice(1, firstReset).every((e) => e === 'run a-hebrew.yaml')).toBe(true);
      expect(events.slice(firstReset + 1)).toEqual(['run b-plain.yaml']);
      expect(readFileSync(ctx.logPath, 'utf8')).toContain('device setup for');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
