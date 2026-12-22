import { join } from 'node:path';

import { result } from '../test-support/fake-context.ts';
import type { IosRunner } from './ios.ts';
import { IosSimulator, MAX_SIMULATOR_RESTARTS, pickSimulator, TEST_BUNDLE_ID } from './ios.ts';

const LIST = JSON.stringify({
  devices: {
    'com.apple.CoreSimulator.SimRuntime.iOS-17-5': [{ udid: 'OLD', name: 'iPhone 15', state: 'Shutdown', isAvailable: true }],
    'com.apple.CoreSimulator.SimRuntime.iOS-18-2': [
      { udid: 'IPAD', name: 'iPad Air', state: 'Shutdown', isAvailable: true },
      { udid: 'NEW', name: 'iPhone 16', state: 'Shutdown', isAvailable: true },
    ],
  },
});

function sim(answer: (args: readonly string[]) => Partial<ReturnType<typeof result>> = () => ({})) {
  const calls: (readonly string[])[] = [];
  const run: IosRunner = (_c, args) => {
    calls.push(args);
    return Promise.resolve(result(answer(args)));
  };
  return { s: new IosSimulator(run), calls };
}

describe('IosSimulator', () => {
  it('picks a booted simulator, else an iPhone on the newest runtime', () => {
    expect(pickSimulator(LIST)?.udid).toBe('NEW');
    expect(pickSimulator(LIST, 'iPhone 15')?.udid).toBe('OLD');
  });

  it('boots the simulator and waits for bootstatus', async () => {
    const { s, calls } = sim((args) => (args.includes('list') ? { output: LIST } : {}));
    await expect(s.boot()).resolves.toBe('NEW');
    expect(calls).toEqual([
      ['simctl', 'list', 'devices', 'available', '-j'],
      ['simctl', 'boot', 'NEW'],
      ['simctl', 'bootstatus', 'NEW', '-b'],
    ]);
  });

  it('installs the app, launches with -key value arguments, and reads results from the data container', async () => {
    const { s, calls } = sim((args) => (args.includes('get_app_container') ? { output: '/data/Containers/X\n' } : {}));
    await s.install(__filename);
    await s.launch(TEST_BUNDLE_ID, { mode: 'golden' });
    const read = jest.fn((p: string) => (p === join('/data/Containers/X', 'Documents', 'golden-results.json') ? '{"ok":1}' : undefined));
    await expect(s.readDocument(TEST_BUNDLE_ID, 'golden-results.json', read)).resolves.toBe('{"ok":1}');
    expect(calls).toContainEqual(['simctl', 'install', 'booted', __filename]);
    expect(calls).toContainEqual(['simctl', 'launch', 'booted', TEST_BUNDLE_ID, '-mode', 'golden']);
    expect(calls).toContainEqual(['simctl', 'get_app_container', 'booted', 'com.thomasjbarrerasconsulting.faces.test', 'data']);
  });

  it('asks simctl for the data container once per install, not on every results poll', async () => {
    const { s, calls } = sim((args) => (args.includes('get_app_container') ? { output: '/data/Containers/X\n' } : {}));
    const read = () => undefined;
    await s.install(__filename);
    for (let i = 0; i < 5; i++) await s.readDocument(TEST_BUNDLE_ID, 'golden-results.json', read);
    expect(calls.filter((a) => a.includes('get_app_container'))).toHaveLength(1);
    await s.install(__filename);
    await s.readDocument(TEST_BUNDLE_ID, 'golden-results.json', read);
    expect(calls.filter((a) => a.includes('get_app_container'))).toHaveLength(2);
  });

  it('warms a fresh install up by launching and terminating the app once (010 R-5 option b)', async () => {
    const { s, calls } = sim();
    await s.warmUp(TEST_BUNDLE_ID);
    expect(calls).toEqual([
      ['simctl', 'launch', 'booted', TEST_BUNDLE_ID],
      ['simctl', 'terminate', 'booted', TEST_BUNDLE_ID],
    ]);
  });

  it('sets the per-app language with defaults and deletes it on reset (008 T096)', async () => {
    const { s, calls } = sim();
    await s.launch(TEST_BUNDLE_ID, {});
    calls.length = 0;
    await s.setAppLanguages(TEST_BUNDLE_ID, ['he']);
    await s.setAppLanguages(TEST_BUNDLE_ID, undefined);
    expect(calls).toEqual([
      ['simctl', 'terminate', 'booted', TEST_BUNDLE_ID],
      ['simctl', 'spawn', 'booted', 'defaults', 'write', TEST_BUNDLE_ID, 'AppleLanguages', '-array', 'he'],
      ['simctl', 'terminate', 'booted', TEST_BUNDLE_ID],
      ['simctl', 'spawn', 'booted', 'defaults', 'delete', TEST_BUNDLE_ID, 'AppleLanguages'],
    ]);
  });

  it('never asks simctl to terminate an app that has not run since install (010 A-49)', async () => {
    const { s, calls } = sim();
    await s.install(__filename);
    await s.launch(TEST_BUNDLE_ID, { mode: 'golden' });
    await s.launch(TEST_BUNDLE_ID, { mode: 'golden' });
    await s.install(__filename);
    await s.launch(TEST_BUNDLE_ID, {});
    expect(calls.map((a) => a[1])).toEqual(['install', 'launch', 'terminate', 'launch', 'install', 'launch']);
  });

  it('names the step that failed', async () => {
    const { s } = sim(() => ({ exitCode: 1, tail: 'Unable to boot device' }));
    await expect(s.boot()).rejects.toThrow(/simctl list: Unable to boot device/);
    const t = sim(() => ({ exitCode: null, timedOut: true }));
    await expect(t.s.install(__filename)).rejects.toThrow(/install: timed out after 2m/);
  });
});

describe('IosSimulator restart of a hung simulator (CI)', () => {
  afterEach(() => {
    IosSimulator.restarts = 0;
  });

  function hung(options: { restartWhenHung: boolean }, hangs: number, step = 'terminate') {
    const calls: string[] = [];
    let left = hangs;
    const run: IosRunner = (command, args) => {
      calls.push([command, ...args].join(' '));
      if (args.includes('list')) return Promise.resolve(result({ output: LIST }));
      if (args[1] === step && left > 0) {
        left--;
        return Promise.resolve(result({ exitCode: null, timedOut: true }));
      }
      return Promise.resolve(result({}));
    };
    return { s: new IosSimulator(run, options), calls };
  }

  it('restarts the simulator service and boots again when a simctl call hangs, then retries the call', async () => {
    const { s, calls } = hung({ restartWhenHung: true }, 1, 'launch');
    await s.boot();
    calls.length = 0;
    await s.launch(TEST_BUNDLE_ID, { mode: 'golden' });
    expect(calls).toEqual([
      `xcrun simctl launch booted ${TEST_BUNDLE_ID} -mode golden`,
      'killall -9 com.apple.CoreSimulator.CoreSimulatorService',
      'pkill -9 -f launchd_sim',
      'xcrun simctl shutdown NEW',
      'xcrun simctl boot NEW',
      'xcrun simctl bootstatus NEW -b',
      `xcrun simctl launch booted ${TEST_BUNDLE_ID} -mode golden`,
    ]);
  });

  it('restarts on a hung terminate without asking again, since the restart stopped the app', async () => {
    const { s, calls } = hung({ restartWhenHung: true }, 1);
    await s.boot();
    await s.launch(TEST_BUNDLE_ID, {});
    calls.length = 0;
    await s.launch(TEST_BUNDLE_ID, {});
    expect(calls).toEqual([
      `xcrun simctl terminate booted ${TEST_BUNDLE_ID}`,
      'killall -9 com.apple.CoreSimulator.CoreSimulatorService',
      'pkill -9 -f launchd_sim',
      'xcrun simctl shutdown NEW',
      'xcrun simctl boot NEW',
      'xcrun simctl bootstatus NEW -b',
      `xcrun simctl launch booted ${TEST_BUNDLE_ID}`,
    ]);
  });

  it('never restarts outside CI', async () => {
    const { s, calls } = hung({ restartWhenHung: false }, 1, 'launch');
    await s.boot();
    calls.length = 0;
    await expect(s.launch(TEST_BUNDLE_ID, {})).rejects.toThrow(/launch: timed out/);
    expect(calls.some((c) => c.startsWith('killall'))).toBe(false);
  });

  it('restarts at most MAX_SIMULATOR_RESTARTS times per run, across simulators', async () => {
    const first = hung({ restartWhenHung: true }, 10, 'launch');
    await first.s.boot();
    await expect(first.s.launch(TEST_BUNDLE_ID, {})).rejects.toThrow(/launch: timed out/);
    await expect(first.s.launch(TEST_BUNDLE_ID, {})).rejects.toThrow(/launch: timed out/);
    const second = hung({ restartWhenHung: true }, 10, 'launch');
    await second.s.boot();
    await expect(second.s.launch(TEST_BUNDLE_ID, {})).rejects.toThrow(/launch: timed out/);
    const kills = [...first.calls, ...second.calls].filter((c) => c.startsWith('killall')).length;
    expect(kills).toBe(MAX_SIMULATOR_RESTARTS);
  });
});
