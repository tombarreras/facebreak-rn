// The checks of the verify command, in run order (contracts/verify-cli.md; 009
// contracts/verify-cli-amendments.md). `CHECKS` is the single list of check definitions: adding a
// check means adding one definition here and one runner in scripts/verify/checks/index.ts
// (scripts/verify/README.md).

export type VerifyMode = 'fast' | 'full';
export type DevicePlatform = 'android' | 'ios';

/** The CI job that runs a check (`npm run verify -- --job <ciJob>`). */
export const CI_JOBS = ['static', 'android-build', 'android', 'android-16kb', 'ios'] as const;
export type CiJob = (typeof CI_JOBS)[number];

interface Definition<Id extends string> {
  readonly id: Id;
  /** Modes in which the check runs. */
  readonly modes: readonly VerifyMode[];
  /** True when the check can only run on a macOS host (iOS builds and simulators). */
  readonly macOnly: boolean;
  /** Checks that must not have failed for this one to run. */
  readonly dependsOn: readonly Id[];
  /** True for checks that run on a device or emulator; only these may be retried. */
  readonly device: boolean;
  /** The device platform of a build, golden or e2e check. */
  readonly platform?: DevicePlatform;
  /** The CI job that runs this check. */
  readonly ciJob: CiJob;
}

const BOTH = ['fast', 'full'] as const;
const FULL = ['full'] as const;

const DEFINITIONS = [
  { id: 'typecheck', modes: BOTH, macOnly: false, dependsOn: [], device: false, ciJob: 'static' },
  { id: 'lint', modes: BOTH, macOnly: false, dependsOn: [], device: false, ciJob: 'static' },
  { id: 'core-boundary', modes: BOTH, macOnly: false, dependsOn: [], device: false, ciJob: 'static' },
  { id: 'unit', modes: BOTH, macOnly: false, dependsOn: [], device: false, ciJob: 'static' },
  { id: 'release-guard', modes: BOTH, macOnly: false, dependsOn: [], device: false, ciJob: 'static' },
  { id: 'secrets', modes: BOTH, macOnly: false, dependsOn: [], device: false, ciJob: 'static' },
  // 007 contracts/licenses-build.md § Verify check: the js-only licence list and attribution coverage.
  { id: 'licenses', modes: BOTH, macOnly: false, dependsOn: [], device: false, ciJob: 'static' },
  // Needs the private assets (001 research A-37), so it runs in the job that fetches them.
  { id: 'golden-preflight', modes: BOTH, macOnly: false, dependsOn: [], device: false, ciJob: 'android-build' },
  { id: 'build-android', modes: FULL, macOnly: false, dependsOn: [], device: false, platform: 'android', ciJob: 'android-build' },
  // 16 KB page size (009 FR-001 - FR-003): the packaged APK and the resolved AARs.
  { id: 'native-16kb', modes: FULL, macOnly: false, dependsOn: ['build-android'], device: false, platform: 'android', ciJob: 'android-build' },
  // 004 SC-006: no photo-library, media or microphone permission in the built test app.
  { id: 'permissions-android', modes: FULL, macOnly: false, dependsOn: ['build-android'], device: false, platform: 'android', ciJob: 'android-build' },
  {
    id: 'golden-android',
    modes: FULL,
    macOnly: false,
    dependsOn: ['golden-preflight', 'build-android'],
    device: true,
    platform: 'android',
    ciJob: 'android',
  },
  // 004 SC-005 device part: golden-device still mode (prepareImage on still/exif-1 … exif-8).
  { id: 'golden-still-android', modes: FULL, macOnly: false, dependsOn: ['build-android'], device: true, platform: 'android', ciJob: 'android' },
  // 005 SC-003, FR-017: the rendered share reference images and the EXIF scan.
  { id: 'golden-share-android', modes: FULL, macOnly: false, dependsOn: ['build-android'], device: true, platform: 'android', ciJob: 'android' },
  { id: 'e2e-android', modes: FULL, macOnly: false, dependsOn: ['build-android'], device: true, platform: 'android', ciJob: 'android' },
  // The Maestro flows tagged 16kb on a 16 KB-page emulator (009 FR-004 - FR-006).
  {
    id: 'e2e-android-16kb',
    modes: FULL,
    macOnly: false,
    dependsOn: ['build-android'],
    device: true,
    platform: 'android',
    ciJob: 'android-16kb',
  },
  { id: 'build-ios', modes: FULL, macOnly: true, dependsOn: [], device: false, platform: 'ios', ciJob: 'ios' },
  { id: 'permissions-ios', modes: FULL, macOnly: true, dependsOn: ['build-ios'], device: false, platform: 'ios', ciJob: 'ios' },
  {
    id: 'golden-ios',
    modes: FULL,
    macOnly: true,
    dependsOn: ['golden-preflight', 'build-ios'],
    device: true,
    platform: 'ios',
    ciJob: 'ios',
  },
  { id: 'golden-still-ios', modes: FULL, macOnly: true, dependsOn: ['build-ios'], device: true, platform: 'ios', ciJob: 'ios' },
  { id: 'golden-share-ios', modes: FULL, macOnly: true, dependsOn: ['build-ios'], device: true, platform: 'ios', ciJob: 'ios' },
  { id: 'e2e-ios', modes: FULL, macOnly: true, dependsOn: ['build-ios'], device: true, platform: 'ios', ciJob: 'ios' },
] as const satisfies readonly Definition<string>[];

export type CheckId = (typeof DEFINITIONS)[number]['id'];
export type CheckDefinition = Definition<CheckId>;

export const CHECKS: readonly CheckDefinition[] = DEFINITIONS;

/** Every check ID, in run order (derived from `CHECKS`). */
export const CHECK_IDS: readonly CheckId[] = CHECKS.map((c) => c.id);

/** The platform a CI job's checks run for (`--job` implies `--platform`). */
export const CI_JOB_PLATFORM: Readonly<Record<CiJob, DevicePlatform | undefined>> = {
  static: undefined,
  'android-build': 'android',
  android: 'android',
  'android-16kb': 'android',
  ios: 'ios',
};

export function isCheckId(value: unknown): value is CheckId {
  return typeof value === 'string' && (CHECK_IDS as readonly string[]).includes(value);
}

export function isCiJob(value: unknown): value is CiJob {
  return typeof value === 'string' && (CI_JOBS as readonly string[]).includes(value);
}

export function checkById(id: CheckId): CheckDefinition {
  const check = CHECKS.find((c) => c.id === id);
  if (!check) throw new Error(`unknown check: ${String(id)}`);
  return check;
}

/** The checks a CI job runs, in list order. */
export function checksForJob(job: CiJob): readonly CheckDefinition[] {
  return CHECKS.filter((c) => c.ciJob === job);
}
