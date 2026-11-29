// The registered check runners. A check with no runner here is reported as
// `fail (not implemented)` (research A-29).
import type { RunnerRegistry } from '../types.ts';
import { buildAndroid } from './build-android.ts';
import { androidE2eDriver } from '../device/android-e2e-driver.ts';
import { androidGoldenDriver } from '../device/android-golden-driver.ts';
import { iosE2eDriver, iosGoldenDriver } from '../device/ios-drivers.ts';
import { buildIos } from './build-ios.ts';
import { createE2eCheck } from './e2e-device.ts';
import { coreBoundary } from './core-boundary.ts';
import { createGoldenDeviceCheck } from './golden-device.ts';
import { goldenPreflight } from './golden-preflight.ts';
import { releaseGuard } from './release-guard.ts';
import { secrets } from './secrets.ts';
import { lint } from './lint.ts';
import { typecheck } from './typecheck.ts';
import { unit } from './unit.ts';

export const RUNNERS: RunnerRegistry = {
  typecheck,
  lint,
  'core-boundary': coreBoundary,
  unit,
  'release-guard': releaseGuard,
  secrets,
  'golden-preflight': (ctx) => goldenPreflight(ctx),
  'build-android': (ctx) => buildAndroid(ctx),
  'golden-android': createGoldenDeviceCheck('android', androidGoldenDriver),
  'e2e-android': createE2eCheck('android', androidE2eDriver),
  'build-ios': (ctx) => buildIos(ctx),
  'golden-ios': createGoldenDeviceCheck('ios', iosGoldenDriver),
  'e2e-ios': createE2eCheck('ios', iosE2eDriver),
};
