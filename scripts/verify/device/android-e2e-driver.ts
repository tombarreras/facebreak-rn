// The Android E2eDriver: device or emulator, the test APK, screenrecord and logcat.
import { testApkPath } from '../checks/build-android.ts';
import type { DeviceSetup, E2eDriver } from '../checks/e2e-device.ts';
import type { CheckContext } from '../types.ts';
import type { AndroidDevice } from './android.ts';
import { TEST_PACKAGE } from './android.ts';
import { androidDevice } from './android-golden-driver.ts';
import { startAndroidRecording } from './recording.ts';

/**
 * Maestro's Android driver start-up limit (MAESTRO_DRIVER_STARTUP_TIMEOUT). On a freshly booted CI
 * emulator the default ran out (run 49842689158, 010 A-39).
 */
export const MAESTRO_ANDROID_DRIVER_TIMEOUT_MS = 60_000;

export function androidE2eDriver(ctx: CheckContext): E2eDriver {
  const device: AndroidDevice = androidDevice(ctx);
  const env: NodeJS.ProcessEnv = { MAESTRO_DRIVER_STARTUP_TIMEOUT: String(MAESTRO_ANDROID_DRIVER_TIMEOUT_MS) };
  return {
    get maestroEnv() {
      return env;
    },
    prepare: async () => {
      const serial = await device.ensureDevice(ctx.env.FACEBREAK_AVD);
      env.ANDROID_SERIAL = serial;
      // A slow emulator's launcher can stop responding, and its "isn't responding" dialog then covers
      // the app (counted run 49885561106, 010 A-44). Test devices hide system error dialogs.
      await device.adbRun(['shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1'], { timeoutMs: 30_000 });
      // The system reads that setting only at boot or on a configuration change, so on a running
      // emulator it did nothing: the dialog came back (run 50531580166, 006 A-44). A night-mode
      // round trip is a configuration change; the original mode is put back.
      await applyHideErrorDialogs(device, ctx);
      await device.install(testApkPath(ctx.artifactsDir));
      // A freshly booted emulator is still busy with first-boot work; let it settle (010 A-39).
      const readings = await device.waitForIdle();
      ctx.log(`[${ctx.id}] 1-minute load before the first flow: ${readings.length > 0 ? readings.join(', ') : 'unreadable'}\n`);
    },
    beforeRetry: () => device.recover(),
    pageSize: async () => {
      const result = await device.adbRun(['shell', 'getconf', 'PAGE_SIZE'], { timeoutMs: 30_000 });
      const value = Number(result.output.trim().split(/\s+/).at(-1));
      return result.exitCode === 0 && Number.isInteger(value) && value > 0 ? value : undefined;
    },
    startRecording: (dir) => startAndroidRecording(device.adb, device.serial, dir, { run: (c, a, o) => ctx.run(c, a, o) }),
    // 008 T096: the per-app language a user sets in system settings (Android 13+ LocaleManager).
    // Clearing the app's data also clears its per-app language (run 50608102596, research A-52), so
    // the harness clears it first and the flow launches without Maestro's clearState.
    applyDeviceSetup: async (setup: DeviceSetup) => {
      await clearAppData(device);
      await setAppLocales(device, setup.appLocales?.join(',') ?? '');
    },
    resetDeviceSetup: () => setAppLocales(device, ''),
  };
}

/** `pm clear`: the app's data, as Maestro's clearState, before a device setup that clearing would undo. */
async function clearAppData(device: AndroidDevice): Promise<void> {
  const result = await device.adbRun(['shell', 'pm', 'clear', TEST_PACKAGE], { timeoutMs: 30_000 });
  if (result.exitCode !== 0) throw new Error(`device-setup: pm clear failed: ${result.output.trim() || `exit code ${String(result.exitCode)}`}`);
}

/** `cmd locale set-app-locales`; an empty list goes back to the system language. */
async function setAppLocales(device: AndroidDevice, locales: string): Promise<void> {
  // adb shell joins its arguments into one remote command line, so the empty list is quoted.
  const result = await device.adbRun(['shell', 'cmd', 'locale', 'set-app-locales', TEST_PACKAGE, '--locales', locales === '' ? '""' : locales], { timeoutMs: 30_000 });
  if (result.exitCode !== 0) throw new Error(`device-setup: set-app-locales ${locales || '(reset)'} failed: ${result.output.trim() || `exit code ${String(result.exitCode)}`}`);
}

const NIGHT_MODE = /Night mode:\s*(\w+)/i;

/** Forces a configuration change so hide_error_dialogs takes effect, then logs the system's flag. */
async function applyHideErrorDialogs(device: AndroidDevice, ctx: CheckContext): Promise<void> {
  const before = await device.adbRun(['shell', 'cmd', 'uimode', 'night'], { timeoutMs: 30_000 });
  const original = NIGHT_MODE.exec(before.output)?.[1]?.toLowerCase();
  const restore = original === 'yes' || original === 'auto' ? original : 'no';
  await device.adbRun(['shell', 'cmd', 'uimode', 'night', restore === 'yes' ? 'no' : 'yes'], { timeoutMs: 30_000 });
  await device.adbRun(['shell', 'cmd', 'uimode', 'night', restore], { timeoutMs: 30_000 });
  const dump = await device.adbRun(['shell', 'dumpsys', 'activity'], { timeoutMs: 30_000 });
  const flag = /mShowDialogs=(\w+)/.exec(dump.output)?.[1] ?? 'unreadable';
  ctx.log(`[${ctx.id}] system error dialogs: mShowDialogs=${flag} (night mode ${original ?? 'unreadable'} restored)\n`);
}
