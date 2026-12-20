import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { testApkPath } from '../checks/build-android.ts';
import { fakeContext } from '../test-support/fake-context.ts';
import { androidE2eDriver, closeOtherAppsNotResponding, MAESTRO_ANDROID_DRIVER_TIMEOUT_MS } from './android-e2e-driver.ts';

describe('androidE2eDriver (010 A-39)', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-android-e2e-'));
    const apk = testApkPath(join(root, 'artifacts'));
    mkdirSync(dirname(apk), { recursive: true });
    writeFileSync(apk, 'apk');
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('after install, waits for an idle device and logs the load readings; gives Maestro a longer driver start-up', async () => {
    const ctx = fakeContext({
      id: 'e2e-android-16kb',
      repoRoot: root,
      answer: ({ args }) => {
        if (args.includes('devices')) return { output: 'List of devices attached\nemulator-5554\tdevice\n' };
        if (args.includes('pm')) return { output: 'package:/system/framework/framework-res.apk\n' };
        if (args.includes('nproc')) return { output: '4\n' };
        if (args.includes('/proc/loadavg')) return { output: '1.50 2.00 2.00 1/800 99\n' };
        return {};
      },
    });
    const driver = androidE2eDriver(ctx);
    await driver.prepare();
    const order = ctx.commands.map((c) => (c.args.includes('install') ? 'install' : c.args.includes('/proc/loadavg') ? 'load' : null)).filter(Boolean);
    expect(order).toEqual(['install', 'load']);
    expect(readFileSync(ctx.logPath, 'utf8')).toContain('1-minute load before the first flow: 1.5');
    // 010 A-44: a system "isn't responding" dialog covered the app on a slow emulator.
    const hide = ctx.commands.findIndex((c) => c.args.join(' ').includes('settings put global hide_error_dialogs 1'));
    expect(hide).toBeGreaterThan(-1);
    expect(hide).toBeLessThan(ctx.commands.findIndex((c) => c.args.includes('install')));
    // 006 A-44: the setting only takes effect on a configuration change, so a night-mode round trip
    // follows it, before the install, and the original mode is put back.
    const lines = ctx.commands.map((c) => c.args.join(' '));
    const toggled = lines.findIndex((l) => l.endsWith('cmd uimode night yes'));
    const restored = lines.findIndex((l) => l.endsWith('cmd uimode night no'));
    expect(toggled).toBeGreaterThan(hide);
    expect(restored).toBeGreaterThan(toggled);
    expect(restored).toBeLessThan(ctx.commands.findIndex((c) => c.args.includes('install')));
    expect(readFileSync(ctx.logPath, 'utf8')).toContain('system error dialogs: mShowDialogs=');
    expect(driver.maestroEnv).toMatchObject({ ANDROID_SERIAL: 'emulator-5554', MAESTRO_DRIVER_STARTUP_TIMEOUT: String(MAESTRO_ANDROID_DRIVER_TIMEOUT_MS) });
  });

  it('sets the per-app locales for a device-setup flow and resets them to the system language (008 T093)', async () => {
    const ctx = fakeContext({ id: 'e2e-android', repoRoot: root });
    const driver = androidE2eDriver(ctx);
    await driver.applyDeviceSetup?.({ appLocales: ['he'] });
    await driver.resetDeviceSetup?.({ appLocales: ['he'] });
    const lines = ctx.commands.map((c) => c.args.join(' '));
    // Clearing the data clears the per-app language too, so the clear comes first (research A-52).
    const cleared = lines.findIndex((l) => l.endsWith('shell pm clear com.thomasjbarrerasconsulting.faces.test'));
    expect(cleared).toBeGreaterThan(-1);
    expect(cleared).toBeLessThan(lines.findIndex((l) => l.includes('set-app-locales')));
    expect(lines.filter((l) => l.includes('pm clear'))).toHaveLength(1);
    expect(lines.filter((l) => l.includes('set-app-locales'))).toEqual([
      expect.stringMatching(/shell cmd locale set-app-locales com\.thomasjbarrerasconsulting\.faces\.test --locales he$/),
      expect.stringMatching(/shell cmd locale set-app-locales com\.thomasjbarrerasconsulting\.faces\.test --locales ""$/),
    ]);
  });

  it('fails the flow setup when clearing the app data fails', async () => {
    const ctx = fakeContext({ id: 'e2e-android', repoRoot: root, answer: ({ args }) => (args.includes('clear') ? { exitCode: 1, output: 'Failed' } : {}) });
    await expect(androidE2eDriver(ctx).applyDeviceSetup?.({ appLocales: ['he'] })).rejects.toThrow(/pm clear failed: Failed/);
    expect(ctx.commands.some((c) => c.args.includes('set-app-locales'))).toBe(false);
  });

  it('fails the flow setup when set-app-locales fails', async () => {
    const ctx = fakeContext({ id: 'e2e-android', repoRoot: root, answer: ({ args }) => (args.includes('set-app-locales') ? { exitCode: 255, output: 'Unknown command' } : {}) });
    await expect(androidE2eDriver(ctx).applyDeviceSetup?.({ appLocales: ['he'] })).rejects.toThrow(/set-app-locales he failed: Unknown command/);
  });
});

describe('closeOtherAppsNotResponding (008 A-53)', () => {
  function fakeDevice(windows: string) {
    const calls: string[] = [];
    return {
      calls,
      device: {
        adbRun: (args: readonly string[]) => {
          calls.push(args.join(' '));
          return Promise.resolve({ exitCode: 0, output: args.includes('dumpsys') ? windows : '', timedOut: false, durationMs: 0 });
        },
      },
    };
  }
  const logs: string[] = [];
  const ctx = { id: 'e2e-android', log: (line: string) => void logs.push(line) } as never;

  it("stops another app whose \"isn't responding\" dialog is showing", async () => {
    const { calls, device } = fakeDevice('  Window #3 Window{a1 u0 Application Not Responding: com.google.android.apps.nexuslauncher}:\n');
    await closeOtherAppsNotResponding(device as never, ctx);
    expect(calls).toEqual(['shell dumpsys window windows', 'shell am force-stop com.google.android.apps.nexuslauncher']);
    expect(logs.join('')).toContain('closing the "isn\'t responding" dialog of com.google.android.apps.nexuslauncher');
  });

  it("leaves the test app's own dialog alone, so its flow still fails", async () => {
    const { calls, device } = fakeDevice('Window{b2 u0 Application Not Responding: com.thomasjbarrerasconsulting.faces.test}\n');
    await closeOtherAppsNotResponding(device as never, ctx);
    expect(calls).toEqual(['shell dumpsys window windows']);
  });

  it('does nothing when no such dialog is showing', async () => {
    const { calls, device } = fakeDevice('Window{c3 u0 com.thomasjbarrerasconsulting.faces.test/.MainActivity}\n');
    await closeOtherAppsNotResponding(device as never, ctx);
    expect(calls).toEqual(['shell dumpsys window windows']);
  });
});
