// Camera permission status (data-model.md PermissionStatus; research A-6).

export type PermissionStatus = 'not-asked' | 'granted' | 'denied' | 'permanently-denied';

/** VisionCamera's permission status. */
export type PlatformPermission = 'not-determined' | 'authorized' | 'denied' | 'restricted';

/** The answer to the last system prompt of this session, or null when none was shown. */
export type PermissionAnswer = 'granted' | 'refused' | null;

/**
 * Maps the platform status to the screen's status. Android reports `not-determined` again after a
 * soft denial, so a refusal earlier in this session makes it `denied` (can ask again); `denied` and
 * `restricted` from the platform cannot be asked again.
 */
export function mapPermission(platform: PlatformPermission, askedThisSession: boolean, lastAnswer: PermissionAnswer): PermissionStatus {
  switch (platform) {
    case 'authorized':
      return 'granted';
    case 'denied':
    case 'restricted':
      return 'permanently-denied';
    case 'not-determined':
      return askedThisSession && lastAnswer === 'refused' ? 'denied' : 'not-asked';
  }
}
