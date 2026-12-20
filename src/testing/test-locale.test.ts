import * as stub from '../testing-stub/test-locale';
import { TEST_LOCALE_KIND, testLocale } from './test-locale';

describe('testLocale (008 contracts/test-launch.md)', () => {
  it('returns the requested list with the marker', () => {
    expect(testLocale(['es'])).toEqual({ kind: 'FACEBREAK_TEST_LOCALE', tags: ['es'] });
    expect(testLocale(['ar-SA', 'en']).tags).toEqual(['ar-SA', 'en']);
    expect(TEST_LOCALE_KIND).toBe('FACEBREAK_TEST_LOCALE');
  });

  it('gives no list when nothing is asked (the device list applies)', () => {
    expect(testLocale()).toEqual({ kind: 'FACEBREAK_TEST_LOCALE' });
    expect(testLocale([])).toEqual({ kind: 'FACEBREAK_TEST_LOCALE' });
  });

  it('returns the pseudo definition for en-XA and ar-XB (research §10)', () => {
    expect(testLocale(['en-XA']).pseudo).toMatchObject({ tag: 'en-XA', direction: 'ltr', formatLocale: 'en', mode: 'accented' });
    expect(testLocale(['ar-XB']).pseudo).toMatchObject({ tag: 'ar-XB', direction: 'rtl', formatLocale: 'ar', mode: 'bidi' });
    expect(testLocale(['ja']).pseudo).toBeUndefined();
  });
});

describe('src/testing-stub/test-locale.ts', () => {
  it('stays on English until the release switch (research A-22)', () => {
    expect(stub.testLocale(['es'])).toEqual({ kind: stub.TEST_LOCALE_KIND, tags: ['en'] });
    expect(stub.testLocale(['en-XA']).pseudo).toBeUndefined();
    expect(stub.TEST_LOCALE_KIND).not.toMatch(/^FACEBREAK_/);
  });
});
