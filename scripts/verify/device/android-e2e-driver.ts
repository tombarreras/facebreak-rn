// The Android E2eDriver: device or emulator, the test APK, screenrecord and logcat.
import { testApkPath } from '../checks/build-android.ts';
import type { E2eDriver } from '../checks/e2e-device.ts';
import type { CheckContext } from '../types.ts';
import type { AndroidDevice } from './android.ts';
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
  };
}
