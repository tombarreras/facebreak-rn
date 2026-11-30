import { describe, expect, it } from '@jest/globals';

import { NativeFormatError } from './elf.ts';
import { judgeLibrary, nativeLibraryPath, PAGE_16K } from './page-size.ts';

const ok = { elfClass: 64 as const, loadAligns: [16384, 16384] };
const apk = 'artifacts/build/android/app-test.apk';
const stored = (dataOffset: number) => ({ name: 'lib/x86_64/libfoo.so', method: 0, dataOffset, compressedSize: 1, uncompressedSize: 1 });

describe('judgeLibrary', () => {
  it('passes an aligned, stored, 16 KB-aligned library', () => {
    const lib = judgeLibrary({ name: 'libfoo.so', abi: 'x86_64', source: 'apk', origin: 'built from source', elf: ok, entry: stored(PAGE_16K * 3), package: apk });
    expect(lib).toEqual({
      name: 'libfoo.so',
      abi: 'x86_64',
      source: 'apk',
      package: apk,
      origin: 'built from source',
      minAlign: 16384,
      storage: 'stored',
      offsetAligned: true,
      verdict: 'pass',
    });
  });

  it('fails p_align 4096 naming library, ABI and origin', () => {
    const lib = judgeLibrary({ name: 'libtflite.so', abi: 'arm64-v8a', source: 'aar', origin: 'org.tensorflow:tensorflow-lite:2.14.0', elf: { elfClass: 64, loadAligns: [16384, 4096] }, package: 'x.aar' });
    expect(lib.verdict).toBe('fail');
    expect(lib.minAlign).toBe(4096);
    expect(lib.problem).toBe('libtflite.so (arm64-v8a, org.tensorflow:tensorflow-lite:2.14.0): segment alignment 4096 < 16384');
  });

  it('fails a DEFLATED APK entry', () => {
    const lib = judgeLibrary({ name: 'libfoo.so', abi: 'x86_64', source: 'apk', origin: 'built from source', elf: ok, entry: { ...stored(100), method: 8 }, package: apk });
    expect(lib.storage).toBe('deflated');
    expect(lib.problem).toBe(`libfoo.so (x86_64, built from source): stored compressed in ${apk}; cannot be loaded in place`);
  });

  it('fails an unaligned zip offset', () => {
    const lib = judgeLibrary({ name: 'libfoo.so', abi: 'x86_64', source: 'aab', origin: 'built from source', elf: ok, entry: stored(4096), package: 'app.aab' });
    expect(lib.offsetAligned).toBe(false);
    expect(lib.problem).toBe('libfoo.so (x86_64, built from source): zip offset 4096 is not 16 KB-aligned in app.aab');
  });

  it('fails an unparsable ELF', () => {
    const lib = judgeLibrary({ name: 'libbad.so', abi: 'x86', source: 'apk', origin: 'built from source', elf: new NativeFormatError('bad magic'), entry: stored(PAGE_16K), package: apk });
    expect(lib).toMatchObject({ verdict: 'fail', minAlign: 0, problem: 'libbad.so (x86): not a valid ELF file' });
  });

  it.each(['armeabi-v7a', 'x86'])('marks a misaligned 32-bit (%s) library not-applicable, keeping the problem text', (abi) => {
    const lib = judgeLibrary({ name: 'libjsi.so', abi, source: 'aar', origin: 'g:n:1', elf: { elfClass: 32, loadAligns: [4096] }, package: 'x.aar' });
    expect(lib).toMatchObject({ verdict: 'not-applicable', minAlign: 4096, problem: `libjsi.so (${abi}, g:n:1): segment alignment 4096 < 16384` });
  });

  it.each(['arm64-v8a', 'x86_64'])('still fails a misaligned 64-bit (%s) library', (abi) => {
    const lib = judgeLibrary({ name: 'libjsi.so', abi, source: 'aar', origin: 'g:n:1', elf: { elfClass: 64, loadAligns: [4096] }, package: 'x.aar' });
    expect(lib.verdict).toBe('fail');
  });

  it('still fails an unparsable 32-bit ELF', () => {
    const lib = judgeLibrary({ name: 'libbad.so', abi: 'armeabi-v7a', source: 'aar', origin: 'g:n:1', elf: new NativeFormatError('bad magic'), package: 'x.aar' });
    expect(lib.verdict).toBe('fail');
  });

  it("gives AAR libraries storage 'n/a' and offsetAligned null", () => {
    const lib = judgeLibrary({ name: 'libfoo.so', abi: 'armeabi-v7a', source: 'aar', origin: 'g:n:1', elf: { elfClass: 32, loadAligns: [16384] }, package: 'x.aar' });
    expect(lib).toMatchObject({ storage: 'n/a', offsetAligned: null, verdict: 'pass' });
  });
});

describe('nativeLibraryPath', () => {
  it.each([
    ['lib/x86_64/libfoo.so', { abi: 'x86_64', name: 'libfoo.so' }],
    ['base/lib/arm64-v8a/libfoo.so', { abi: 'arm64-v8a', name: 'libfoo.so' }],
    ['jni/armeabi-v7a/libbar.so', { abi: 'armeabi-v7a', name: 'libbar.so' }],
    ['assets/lib/x86/libfoo.so', undefined],
    ['lib/x86_64/readme.txt', undefined],
  ])('%s', (path, expected) => {
    expect(nativeLibraryPath(path)).toEqual(expected);
  });
});
