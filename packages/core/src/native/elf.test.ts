import { describe, expect, it } from '@jest/globals';

import { NativeFormatError, readElfLoadAligns } from './elf.ts';
import { makeElf } from './test-data.ts';

describe('readElfLoadAligns', () => {
  it('reads only the PT_LOAD p_align values of a 64-bit ELF', () => {
    const elf = makeElf(64, [
      { type: 6, align: 8 }, // PT_PHDR
      { type: 1, align: 16384 },
      { type: 2, align: 8 }, // PT_DYNAMIC
      { type: 1, align: 65536 },
    ]);
    expect(readElfLoadAligns(elf)).toEqual({ elfClass: 64, loadAligns: [16384, 65536] });
  });

  it('reads a 32-bit ELF', () => {
    expect(readElfLoadAligns(makeElf(32, [{ type: 1, align: 4096 }, { type: 0x6474e551, align: 16 }]))).toEqual({ elfClass: 32, loadAligns: [4096] });
  });

  it('throws NativeFormatError for bad magic', () => {
    const bytes = makeElf(64, [{ type: 1, align: 16384 }]);
    bytes[1] = 0x41;
    expect(() => readElfLoadAligns(bytes)).toThrow(NativeFormatError);
    expect(() => readElfLoadAligns(new Uint8Array(4))).toThrow(/bad magic/);
  });

  it('throws NativeFormatError for an unknown class', () => {
    const bytes = makeElf(64, [{ type: 1, align: 16384 }]);
    bytes[4] = 3;
    expect(() => readElfLoadAligns(bytes)).toThrow(/unknown ELF class 3/);
  });

  it('throws NativeFormatError for truncated program headers', () => {
    const bytes = makeElf(64, [{ type: 1, align: 16384 }, { type: 1, align: 16384 }]);
    expect(() => readElfLoadAligns(bytes.subarray(0, bytes.length - 10))).toThrow(/truncated program headers/);
  });
});
