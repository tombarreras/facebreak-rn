// Share files (contracts/share-core.md § files.ts; data-model.md § Files; FR-025; tasks T004).
import { describe, expect, it } from '@jest/globals';

import { isShareCacheUri, SHARE_CACHE_DIR, shareFileName } from './files.ts';

const ROOT = 'file:///data/user/0/app/cache/';

describe('share files', () => {
  it('names the folder and the file', () => {
    expect(SHARE_CACHE_DIR).toBe('share');
    expect(shareFileName(7)).toBe('7.jpg');
  });

  it.each([ROOT, ROOT.slice(0, -1)])('accepts files under <cacheRoot>/share/ (root %s)', (root) => {
    expect(isShareCacheUri(`${ROOT}share/7.jpg`, root)).toBe(true);
    expect(isShareCacheUri(`${ROOT}share/7.jpg.part`, root)).toBe(true);
  });

  it.each([
    `${ROOT}still/1.jpg`,
    `${ROOT}share`,
    `${ROOT}share/`,
    `${ROOT}shared/1.jpg`,
    `${ROOT}share/../still/1.jpg`,
    `${ROOT}share/%2E%2E/still/1.jpg`,
    'content://media/external/images/1',
    'ph://ABC',
    'file:///data/user/0/app/files/share/1.jpg',
    'file:///sdcard/DCIM/share/1.jpg',
  ])('refuses %s', (uri) => {
    expect(isShareCacheUri(uri, ROOT)).toBe(false);
  });
});
