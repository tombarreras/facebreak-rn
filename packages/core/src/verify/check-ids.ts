// The checks of the verify command, in run order (contracts/verify-cli.md).

export const CHECK_IDS = [
  'typecheck',
  'lint',
  'core-boundary',
  'unit',
  'release-guard',
  'secrets',
  'golden-preflight',
  'build-android',
  'golden-android',
  'e2e-android',
  'build-ios',
  'golden-ios',
  'e2e-ios',
] as const;

export type CheckId = (typeof CHECK_IDS)[number];
export type VerifyMode = 'fast' | 'full';
export type DevicePlatform = 'android' | 'ios';

export interface CheckDefinition {
  readonly id: CheckId;
  /** Modes in which the check runs. */
  readonly modes: readonly VerifyMode[];
  /** True when the check can only run on a macOS host (iOS builds and simulators). */
  readonly macOnly: boolean;
  /** Checks that must not have failed for this one to run. */
  readonly dependsOn: readonly CheckId[];
  /** True for checks that run on a device or emulator; only these may be retried. */
  readonly device: boolean;
  /** The device platform of a build, golden or e2e check. */
  readonly platform?: DevicePlatform;
}

const BOTH: readonly VerifyMode[] = ['fast', 'full'];
const FULL: readonly VerifyMode[] = ['full'];

function staticCheck(id: CheckId): CheckDefinition {
  return { id, modes: BOTH, macOnly: false, dependsOn: [], device: false };
}

export const CHECKS: readonly CheckDefinition[] = [
  staticCheck('typecheck'),
  staticCheck('lint'),
  staticCheck('core-boundary'),
  staticCheck('unit'),
  staticCheck('release-guard'),
  staticCheck('secrets'),
  staticCheck('golden-preflight'),
  { id: 'build-android', modes: FULL, macOnly: false, dependsOn: [], device: false, platform: 'android' },
  {
    id: 'golden-android',
    modes: FULL,
    macOnly: false,
    dependsOn: ['golden-preflight', 'build-android'],
    device: true,
    platform: 'android',
  },
  { id: 'e2e-android', modes: FULL, macOnly: false, dependsOn: ['build-android'], device: true, platform: 'android' },
  { id: 'build-ios', modes: FULL, macOnly: true, dependsOn: [], device: false, platform: 'ios' },
  {
    id: 'golden-ios',
    modes: FULL,
    macOnly: true,
    dependsOn: ['golden-preflight', 'build-ios'],
    device: true,
    platform: 'ios',
  },
  { id: 'e2e-ios', modes: FULL, macOnly: true, dependsOn: ['build-ios'], device: true, platform: 'ios' },
];

export function isCheckId(value: unknown): value is CheckId {
  return typeof value === 'string' && (CHECK_IDS as readonly string[]).includes(value);
}

export function checkById(id: CheckId): CheckDefinition {
  const check = CHECKS.find((c) => c.id === id);
  if (!check) throw new Error(`unknown check: ${String(id)}`);
  return check;
}
