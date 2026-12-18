import { TEST_LOCALE_KIND, testLocale } from './test-locale';

describe('src/testing-stub/test-locale.ts (003 research A-5)', () => {
  it('returns en whatever is asked, without the test-only marker', () => {
    expect(testLocale('es')).toEqual({ kind: TEST_LOCALE_KIND, locale: 'en' });
    expect(testLocale()).toEqual({ kind: TEST_LOCALE_KIND, locale: 'en' });
    expect(TEST_LOCALE_KIND).not.toContain('FACEBREAK_');
  });
});
