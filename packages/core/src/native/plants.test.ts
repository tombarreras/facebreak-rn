import { describe, expect, it } from '@jest/globals';

import { NativeFormatError, readElfLoadAligns } from './elf.ts';
import { firstSixtyFourBitLibrary, plantAlignment } from './plants.ts';
import { makeElf } from './test-data.ts';

describe('plantAlignment (010 R-3)', () => {
  it('sets every PT_LOAD p_align to the planted value in a copy, leaving the input and other segments untouched', () => {
    const elf = makeElf(64, [
      { type: 6, align: 8 }, // PT_PHDR
      { type: 1, align: 16384 },
      { type: 2, align: 8 }, // PT_DYNAMIC
      { type: 1, align: 65536 },
    ]);
    const before = new Uint8Array(elf);
    const planted = plantAlignment(elf, 4096);
    expect(readElfLoadAligns(planted).loadAligns).toEqual([4096, 4096]);
    expect(planted).toHaveLength(elf.length);
    expect(elf).toEqual(before);
    expect(readElfLoadAligns(elf).loadAligns).toEqual([16384, 65536]);
    // Only the p_align fields of the PT_LOAD headers changed.
    const changed = [...planted].flatMap((b, i) => (b === elf[i] ? [] : [i]));
    expect(changed.every((i) => i >= 64)).toBe(true);
  });

  it('rejects 32-bit and non-ELF input', () => {
    expect(() => plantAlignment(makeElf(32, [{ type: 1, align: 4096 }]), 4096)).toThrow(/64-bit ELF/);
    expect(() => plantAlignment(new Uint8Array(64), 4096)).toThrow(NativeFormatError);
  });
});

describe('firstSixtyFourBitLibrary', () => {
  it('chooses the first lib/<abi>/*.so with a 64-bit ABI, in archive order', () => {
    const entries = [
      { name: 'classes.dex' },
      { name: 'lib/armeabi-v7a/libapp.so' },
      { name: 'lib/x86/libapp.so' },
      { name: 'lib/x86_64/libfbjni.so' },
      { name: 'lib/arm64-v8a/libapp.so' },
    ];
    expect(firstSixtyFourBitLibrary(entries)?.name).toBe('lib/x86_64/libfbjni.so');
    expect(firstSixtyFourBitLibrary([{ name: 'lib/armeabi-v7a/libapp.so' }, { name: 'jni/arm64-v8a/libx.so' }])).toBeUndefined();
    expect(firstSixtyFourBitLibrary([])).toBeUndefined();
  });
});
