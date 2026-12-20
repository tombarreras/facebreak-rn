import { TEST_LOCALE_KIND, testLocale } from './test-locale';

describe('src/testing-stub/test-locale.ts (008 research A-22)', () => {
  it('ignores the request so production follows the device list (release switch, T085)', () => {
    expect(testLocale(['es'])).toEqual({ kind: TEST_LOCALE_KIND });
    expect(testLocale(['en-XA'])).toEqual({ kind: TEST_LOCALE_KIND });
    expect(testLocale()).toEqual({ kind: TEST_LOCALE_KIND });
    expect(TEST_LOCALE_KIND).toBe('test-locale-stub');
  });
});
