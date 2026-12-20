// 008 FR-029 (contracts/platform-and-ui.md § App config): after prebuild, the platform locale lists
// must equal the shipped list: Android res/xml/locales_config.xml and iOS Info.plist
// CFBundleLocalizations. A drift (a plugin change, a stale prebuild) fails the build checks.
import { SHIPPED_LOCALE_TAGS } from '../../../packages/core/src/i18n/locale-data.ts';

/** The `android:name` values of a locales_config.xml, in file order. */
export function androidLocalesConfigTags(xml: string): string[] {
  return [...xml.matchAll(/<locale\s+android:name="([^"]+)"/g)].map((m) => m[1] ?? '');
}

/** The CFBundleLocalizations array of an Info.plist (XML form), in file order; null when absent. */
export function iosBundleLocalizations(plist: string): string[] | null {
  const match = /<key>CFBundleLocalizations<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(plist);
  if (!match) return null;
  return [...(match[1] ?? '').matchAll(/<string>([^<]*)<\/string>/g)].map((m) => m[1] ?? '');
}

/** "" when the found list has exactly the shipped tags; otherwise what is missing and extra. */
export function localeListProblem(where: string, found: readonly string[] | null, expected: readonly string[] = SHIPPED_LOCALE_TAGS): string {
  if (found === null) return `${where}: no locale list`;
  const missing = expected.filter((t) => !found.includes(t));
  const extra = found.filter((t) => !expected.includes(t));
  if (missing.length === 0 && extra.length === 0) return '';
  return `${where} differs from SHIPPED_LOCALE_TAGS: ${[missing.length > 0 ? `missing ${missing.join(', ')}` : '', extra.length > 0 ? `extra ${extra.join(', ')}` : ''].filter(Boolean).join('; ')}`;
}
