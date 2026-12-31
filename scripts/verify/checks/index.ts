// The registered check runners. A check with no runner here is reported as
// `fail (not implemented)` (research A-29).
import type { RunnerRegistry } from '../types.ts';
import { buildAndroid } from './build-android.ts';
import { androidE2eDriver } from '../device/android-e2e-driver.ts';
import { androidGoldenDriver } from '../device/android-golden-driver.ts';
import { iosE2eDriver, iosGoldenDriver } from '../device/ios-drivers.ts';
import { buildIos } from './build-ios.ts';
import { createE2e16kbCheck, createE2eCheck, createIosE2eCheck } from './e2e-device.ts';
import { coreBoundary } from './core-boundary.ts';
import { createGoldenDeviceCheck, createShareReferenceCheck, createStillOrientationCheck } from './golden-device.ts';
import { goldenPreflight } from './golden-preflight.ts';
import { releaseGuard } from '../release-guard/release-guard.ts';
import { secrets } from './secrets.ts';
import { licenses } from './licenses.ts';
import { lint } from './lint.ts';
import { native16kb } from './native-16kb.ts';
import { permissionsAndroid, permissionsIos } from './permissions.ts';
import { typecheck } from './typecheck.ts';
import { unit } from './unit.ts';

export const RUNNERS: RunnerRegistry = {
  typecheck,
  lint,
  'core-boundary': coreBoundary,
  unit,
  'release-guard': releaseGuard,
  secrets,
  licenses,
  'golden-preflight': (ctx) => goldenPreflight(ctx),
  'build-android': (ctx) => buildAndroid(ctx),
  'native-16kb': (ctx) => native16kb(ctx),
  'permissions-android': (ctx) => permissionsAndroid(ctx),
  'golden-android': createGoldenDeviceCheck('android', androidGoldenDriver),
  'golden-still-android': createStillOrientationCheck('android', androidGoldenDriver),
  'golden-share-android': createShareReferenceCheck('android', androidGoldenDriver),
  'e2e-android': createE2eCheck('android', androidE2eDriver),
  'e2e-android-16kb': createE2e16kbCheck(androidE2eDriver),
  'build-ios': (ctx) => buildIos(ctx),
  'permissions-ios': (ctx) => permissionsIos(ctx),
  'golden-ios': createGoldenDeviceCheck('ios', iosGoldenDriver),
  'golden-still-ios': createStillOrientationCheck('ios', iosGoldenDriver),
  'golden-share-ios': createShareReferenceCheck('ios', iosGoldenDriver),
  'e2e-ios': createIosE2eCheck(iosE2eDriver),
};

/**
 * Definitions without a runner and runners without a definition (scripts/verify/README.md, "Adding
 * a check"): every check in `CHECKS` needs exactly one runner here.
 */
export function runnerProblems(definitionIds: readonly string[], runners: Readonly<Record<string, unknown>>): string[] {
  const problems: string[] = [];
  for (const id of definitionIds) if (!(id in runners)) problems.push(`${id} has no runner`);
  for (const id of Object.keys(runners)) if (!definitionIds.includes(id)) problems.push(`${id} has no definition`);
  return problems;
}
