import { describe, expect, it } from '@jest/globals';

import { isAppCacheUri, PICKER_CACHE_DIR, STILL_CACHE_DIR, workingCopyName } from './working-copy.ts';

const ROOT = 'file:///data/user/0/app/cache/';

describe('working copies (FR-021, FR-022)', () => {
  it('names and folders', () => {
    expect(workingCopyName(7)).toBe('7.jpg');
    expect(STILL_CACHE_DIR).toBe('still');
    expect(PICKER_CACHE_DIR).toBe('ImagePicker');
  });

  it.each([
    [`${ROOT}still/1.jpg`, ROOT, true],
    [`${ROOT}ImagePicker/abc.jpeg`, ROOT.slice(0, -1), true],
    [ROOT, ROOT, false],
    ['content://media/external/images/1', ROOT, false],
    ['ph://ABC-123', ROOT, false],
    ['file:///data/user/0/app/files/x.jpg', ROOT, false],
    ['file:///data/user/0/app/cache-other/x.jpg', ROOT.slice(0, -1), false],
    [`${ROOT}still/../../files/x.jpg`, ROOT, false],
    [`${ROOT}still/%2E%2E/x.jpg`, ROOT, false],
    [`${ROOT}x.jpg`, '/data/user/0/app/cache/', false],
  ])('isAppCacheUri(%p, %p) = %p', (uri, root, expected) => {
    expect(isAppCacheUri(uri, root)).toBe(expected);
  });
});
