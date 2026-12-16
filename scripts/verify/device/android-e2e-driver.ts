// The Android E2eDriver: device or emulator, the test APK, screenrecord and logcat.
import { testApkPath } from '../checks/build-android.ts';
import type { E2eDriver } from '../checks/e2e-device.ts';
import type { CheckContext } from '../types.ts';
import type { AndroidDevice } from './android.ts';
import { androidDevice } from './android-golden-driver.ts';
import { startAndroidRecording } from './recording.ts';

export function androidE2eDriver(ctx: CheckContext): E2eDriver {
  const device: AndroidDevice = androidDevice(ctx);
  const env: NodeJS.ProcessEnv = {};
  return {
    get maestroEnv() {
      return env;
    },
    prepare: async () => {
      const serial = await device.ensureDevice(ctx.env.FACEBREAK_AVD);
      env.ANDROID_SERIAL = serial;
      await device.install(testApkPath(ctx.artifactsDir));
    },
    pageSize: async () => {
      const result = await device.adbRun(['shell', 'getconf', 'PAGE_SIZE'], { timeoutMs: 30_000 });
      const value = Number(result.output.trim().split(/\s+/).at(-1));
      return result.exitCode === 0 && Number.isInteger(value) && value > 0 ? value : undefined;
    },
    beforeRetry: () => device.recover(),
    startRecording: (dir) => startAndroidRecording(device.adb, device.serial, dir, { run: (c, a, o) => ctx.run(c, a, o) }),
  };
}
