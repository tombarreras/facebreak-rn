// The Android GoldenDriver: emulator or device via adb (research A-19, A-20).
import { testApkPath } from '../checks/build-android.ts';
import type { GoldenDriver } from '../checks/golden-device.ts';
import type { CheckContext } from '../types.ts';
import { AndroidDevice, TEST_PACKAGE } from './android.ts';

export const ANDROID_RESULTS_PATH = 'files/golden-results.json';

export function androidDevice(ctx: CheckContext): AndroidDevice {
  if (!ctx.host.androidSdk) throw new Error('Android SDK not found: set ANDROID_HOME (research A-19)');
  return new AndroidDevice({ sdk: ctx.host.androidSdk, run: (command, args, options) => ctx.run(command, args, options) });
}

export function androidGoldenDriver(ctx: CheckContext): GoldenDriver {
  let device: AndroidDevice | undefined;
  const get = () => {
    device ??= androidDevice(ctx);
    return device;
  };
  return {
    prepare: async () => {
      await get().ensureDevice(ctx.env.FACEBREAK_AVD);
      await get().install(testApkPath(ctx.artifactsDir));
    },
    abi: () => get().primaryAbi(),
    clearResults: () => get().removeAppFile(TEST_PACKAGE, ANDROID_RESULTS_PATH),
    launchGolden: (args) => get().launch(TEST_PACKAGE, args),
    readResults: () => get().readAppFile(TEST_PACKAGE, ANDROID_RESULTS_PATH),
  };
}
