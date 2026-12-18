// The still screen's files (004 data-model.md § Working copies; FR-021, FR-022; tasks T016).
import { FAKE_CACHE_ROOT, fakeFs } from './fake-file-system';
import { countCacheFiles, deleteFile, sweepStillCache, workingCopyPath } from './still-files';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('./fake-file-system')>('./fake-file-system').fakeExpoFileSystem());

const put = (uri: string) => fakeFs.files.set(uri, new Uint8Array([1]));

describe('still-files', () => {
  beforeEach(() => fakeFs.reset());

  it('the working copy is Paths.cache/still/<token>.jpg', () => {
    expect(workingCopyPath(7)).toBe(`${FAKE_CACHE_ROOT}still/7.jpg`);
  });

  it('deletes files in the app cache', () => {
    put(`${FAKE_CACHE_ROOT}still/1.jpg`);
    expect(deleteFile(`${FAKE_CACHE_ROOT}still/1.jpg`)).toBe(true);
    expect(fakeFs.files.size).toBe(0);
  });

  it.each(['content://media/external/images/media/1', 'ph://ABC', 'file:///storage/emulated/0/DCIM/photo.jpg', `${FAKE_CACHE_ROOT}still/../../files/x.jpg`])(
    'refuses %s (FR-021)',
    (uri) => {
      put(uri);
      expect(deleteFile(uri)).toBe(false);
      expect(fakeFs.files.has(uri)).toBe(true);
    },
  );

  it('swallows "not found" and failed deletes', () => {
    expect(() => deleteFile(`${FAKE_CACHE_ROOT}still/missing.jpg`)).not.toThrow();
    put(`${FAKE_CACHE_ROOT}still/2.jpg`);
    fakeFs.failDeletes = true;
    expect(() => deleteFile(`${FAKE_CACHE_ROOT}still/2.jpg`)).not.toThrow();
  });

  it('the cold-start sweep deletes still/ and ImagePicker/ only, and ignores errors (FR-022)', () => {
    put(`${FAKE_CACHE_ROOT}still/1.jpg`);
    put(`${FAKE_CACHE_ROOT}ImagePicker/a.jpeg`);
    put(`${FAKE_CACHE_ROOT}ImagePicker/sub/b.jpeg`);
    put(`${FAKE_CACHE_ROOT}other/keep.bin`);
    expect(countCacheFiles()).toBe(3);
    sweepStillCache();
    expect([...fakeFs.files.keys()]).toEqual([`${FAKE_CACHE_ROOT}other/keep.bin`]);
    expect(countCacheFiles()).toBe(0);
    put(`${FAKE_CACHE_ROOT}still/3.jpg`);
    fakeFs.failDeletes = true;
    expect(() => sweepStillCache()).not.toThrow();
  });
});
