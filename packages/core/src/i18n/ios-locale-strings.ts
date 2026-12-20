// The iOS per-locale InfoPlist strings (008 research A-16; contracts/platform-and-ui.md § App config):
// for every shipped locale, the app name (never translated, FR-011) and the camera usage text from
// `permission.ios.cameraUsage` in that locale (English where the locale has no value yet). Expo writes
// them to <tag>.lproj/InfoPlist.strings from app.config.ts `locales`.
import type { LocaleTag } from './locale-data.ts';
import { SHIPPED_LOCALE_TAGS } from './locale-data.ts';
import { messagesFor } from './locales.ts';

export interface IosLocaleStrings {
  readonly CFBundleDisplayName: string;
  readonly NSCameraUsageDescription: string;
}

/** One entry per shipped locale tag, in SHIPPED_LOCALE_TAGS order. */
export function iosLocaleStrings(displayName = 'FaceBreak'): Record<LocaleTag, IosLocaleStrings> {
  const out = {} as Record<LocaleTag, IosLocaleStrings>;
  for (const tag of SHIPPED_LOCALE_TAGS) {
    out[tag] = { CFBundleDisplayName: displayName, NSCameraUsageDescription: messagesFor(tag)('permission.ios.cameraUsage') };
  }
  return out;
}
