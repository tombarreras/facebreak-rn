// iOS drivers for golden-ios and e2e-ios.
import { join } from 'node:path';

import { derivedDataPath, findApp } from '../checks/build-ios.ts';
import type { E2eDriver } from '../checks/e2e-device.ts';
import type { GoldenDriver } from '../checks/golden-device.ts';
import type { CheckContext } from '../types.ts';
import { IosSimulator, TEST_BUNDLE_ID } from './ios.ts';
import { startIosRecording } from './recording.ts';

export const IOS_RESULTS_FILE = 'golden-results.json';
/**
 * Maestro's iOS driver start-up limit (MAESTRO_DRIVER_STARTUP_TIMEOUT). On a macOS runner the first
 * start took 140 s, past the default (run 52880280992, 010 A-53). It stays below the 6-minute flow limit.
 */
export const MAESTRO_IOS_DRIVER_TIMEOUT_MS = 4 * 60_000;

function simulator(ctx: CheckContext): IosSimulator {
  return new IosSimulator((command, args, options) => ctx.run(command, args, options), { restartWhenHung: ctx.ci });
}

async function bootAndInstall(ctx: CheckContext, sim: IosSimulator): Promise<void> {
  await sim.boot(ctx.env.FACEBREAK_SIMULATOR);
  const app = findApp(join(derivedDataPath(ctx.artifactsDir), 'Build', 'Products', 'Release-iphonesimulator'));
  if (!app) throw new Error('install: no built .app found (run build-ios first)');
  await sim.install(app);
}

export function iosGoldenDriver(ctx: CheckContext): GoldenDriver {
  const sim = simulator(ctx);
  return {
    prepare: () => bootAndInstall(ctx, sim),
    clearResults: () => sim.removeDocument(TEST_BUNDLE_ID, IOS_RESULTS_FILE),
    launchGolden: (args) => sim.launch(TEST_BUNDLE_ID, args),
    readResults: () => sim.readDocument(TEST_BUNDLE_ID, IOS_RESULTS_FILE),
  };
}

export function iosE2eDriver(ctx: CheckContext): E2eDriver {
  const sim = simulator(ctx);
  return {
    maestroEnv: { MAESTRO_DRIVER_STARTUP_TIMEOUT: String(MAESTRO_IOS_DRIVER_TIMEOUT_MS) },
    prepare: async () => {
      await bootAndInstall(ctx, sim);
      await sim.warmUp(TEST_BUNDLE_ID);
    },
    startRecording: (dir) => startIosRecording(dir, { run: (c, a, o) => ctx.run(c, a, o) }),
    // 008 T096: the per-app language, as the Settings app sets it.
    applyDeviceSetup: (setup) => sim.setAppLanguages(TEST_BUNDLE_ID, setup.appLocales),
    resetDeviceSetup: () => sim.setAppLanguages(TEST_BUNDLE_ID, undefined),
  };
}
