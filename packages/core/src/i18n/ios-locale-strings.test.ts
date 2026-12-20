import { describe, expect, it } from '@jest/globals';

import { EN } from './en.ts';
import { iosLocaleStrings } from './ios-locale-strings.ts';
import { messagesFor, SHIPPED_LOCALE_TAGS } from './locales.ts';

describe('iosLocaleStrings (008 research A-16)', () => {
  it('has one entry per shipped tag with the untranslated app name and the localized camera usage text', () => {
    const strings = iosLocaleStrings();
    expect(Object.keys(strings)).toEqual([...SHIPPED_LOCALE_TAGS]);
    for (const tag of SHIPPED_LOCALE_TAGS) {
      expect(strings[tag].CFBundleDisplayName).toBe('FaceBreak');
      expect(strings[tag].NSCameraUsageDescription).toBe(messagesFor(tag)('permission.ios.cameraUsage'));
      expect(strings[tag].NSCameraUsageDescription).not.toBe('');
    }
    expect(strings.en.NSCameraUsageDescription).toBe(EN('permission.ios.cameraUsage'));
  });

  it('uses the variant display name when given', () => {
    expect(iosLocaleStrings('FaceBreak (test)').ja.CFBundleDisplayName).toBe('FaceBreak (test)');
  });
});
