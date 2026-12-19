// The share image's files (005 data-model.md § Files; FR-025, FR-026; tasks T014).
import { FAKE_CACHE_ROOT, fakeFs } from '../still/fake-file-system';
import { clearShareCache, countShareFiles, deleteShareFile, SHARE_FILES, shareFilePath } from './share-files';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../still/fake-file-system')>('../still/fake-file-system').fakeExpoFileSystem());

const put = (uri: string) => fakeFs.files.set(uri, new Uint8Array([1]));
const SHARE = `${FAKE_CACHE_ROOT}share/`;

describe('share-files', () => {
  beforeEach(() => fakeFs.reset());

  it('the share image is Paths.cache/share/<token>.jpg', () => {
    expect(shareFilePath(7)).toBe(`${SHARE}7.jpg`);
    expect(SHARE_FILES.pathFor(3)).toBe(`${SHARE}3.jpg`);
  });

  it('clearShareCache deletes every file in share/, .part included, and nothing else', () => {
    put(`${SHARE}1.jpg`);
    put(`${SHARE}2.jpg.part`);
    put(`${FAKE_CACHE_ROOT}still/1.jpg`);
    expect(countShareFiles()).toBe(2);
    clearShareCache();
    expect([...fakeFs.files.keys()]).toEqual([`${FAKE_CACHE_ROOT}still/1.jpg`]);
    expect(countShareFiles()).toBe(0);
  });

  it('clearShareCache ignores a missing folder and failed deletes', () => {
    expect(() => clearShareCache()).not.toThrow();
    put(`${SHARE}1.jpg`);
    fakeFs.failDeletes = true;
    expect(() => clearShareCache()).not.toThrow();
  });

  it('deleteShareFile deletes the file and its .part, and swallows "not found"', () => {
    put(`${SHARE}4.jpg`);
    put(`${SHARE}4.jpg.part`);
    expect(deleteShareFile(`${SHARE}4.jpg`)).toBe(true);
    expect(fakeFs.files.size).toBe(0);
    expect(deleteShareFile(`${SHARE}5.jpg`)).toBe(true);
    put(`${SHARE}6.jpg`);
    fakeFs.failDeletes = true;
    expect(() => deleteShareFile(`${SHARE}6.jpg`)).not.toThrow();
  });

  it.each([`${FAKE_CACHE_ROOT}still/1.jpg`, 'content://media/external/images/media/1', 'file:///storage/emulated/0/DCIM/1.jpg', `${SHARE}../still/1.jpg`])('refuses %s', (uri) => {
    put(uri);
    expect(deleteShareFile(uri)).toBe(false);
    expect(fakeFs.files.has(uri)).toBe(true);
  });
});
