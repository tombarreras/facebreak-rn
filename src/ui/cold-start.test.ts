// The cold-start sweep with the fake file system (005 FR-026; tasks T014): still/, ImagePicker/ and
// share/ are cleared, other cache folders are kept.
import { FAKE_CACHE_ROOT, fakeFs } from '../adapters/still/fake-file-system';
import { resetColdStartSweep, sweepOnColdStart } from './cold-start';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../adapters/still/fake-file-system')>('../adapters/still/fake-file-system').fakeExpoFileSystem());

const put = (uri: string) => fakeFs.files.set(uri, new Uint8Array([1]));

describe('sweepOnColdStart (default sweep)', () => {
  beforeEach(() => {
    fakeFs.reset();
    resetColdStartSweep();
  });

  it('clears the still, picker and share caches once', () => {
    put(`${FAKE_CACHE_ROOT}still/1.jpg`);
    put(`${FAKE_CACHE_ROOT}ImagePicker/a.jpeg`);
    put(`${FAKE_CACHE_ROOT}share/3.jpg`);
    put(`${FAKE_CACHE_ROOT}share/4.jpg.part`);
    put(`${FAKE_CACHE_ROOT}other/keep.bin`);
    sweepOnColdStart();
    expect([...fakeFs.files.keys()]).toEqual([`${FAKE_CACHE_ROOT}other/keep.bin`]);
    put(`${FAKE_CACHE_ROOT}share/5.jpg`);
    sweepOnColdStart();
    expect(fakeFs.files.has(`${FAKE_CACHE_ROOT}share/5.jpg`)).toBe(true);
  });

  it('never throws when deletes fail', () => {
    put(`${FAKE_CACHE_ROOT}share/3.jpg`);
    put(`${FAKE_CACHE_ROOT}still/1.jpg`);
    fakeFs.failDeletes = true;
    expect(() => sweepOnColdStart()).not.toThrow();
  });
});
