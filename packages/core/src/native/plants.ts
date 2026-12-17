// Planted 16 KB defects for the APK plants run (010 research R-3, contracts/ci-validation.md
// "native-16kb-plants.ts"): bytes in, bytes out. No Node, React Native or Expo import; the ZIP
// rewriting and the check run live in scripts/verify/native-16kb-plants.ts.
import { NativeFormatError, PT_LOAD, readElfLoadAligns } from './elf.ts';
import { nativeLibraryPath, SIXTEEN_KB_ABIS } from './page-size.ts';
import type { ZipEntry } from './zip.ts';

/**
 * A copy of a 64-bit ELF file with the `p_align` of every PT_LOAD segment set to `align`. The input is
 * left untouched. 32-bit and non-ELF input are rejected: 16 KB pages exist only on 64-bit devices.
 */
export function plantAlignment(elfBytes: Uint8Array, align: number): Uint8Array {
  const { elfClass } = readElfLoadAligns(elfBytes);
  if (elfClass !== 64) throw new NativeFormatError('plantAlignment needs a 64-bit ELF file (16 KB pages are 64-bit only)');
  const copy = new Uint8Array(elfBytes);
  const little = copy[5] === 1;
  const dv = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  const phoff = Number(dv.getBigUint64(0x20, little));
  const phentsize = dv.getUint16(0x36, little);
  const phnum = dv.getUint16(0x38, little);
  for (let i = 0; i < phnum; i++) {
    const at = phoff + i * phentsize;
    if (dv.getUint32(at, little) === PT_LOAD) dv.setBigUint64(at + 48, BigInt(align), little);
  }
  return copy;
}

/** The first `lib/<abi>/*.so` entry, in archive order, whose ABI is 64-bit (arm64-v8a or x86_64). */
export function firstSixtyFourBitLibrary<T extends Pick<ZipEntry, 'name'>>(entries: readonly T[]): T | undefined {
  return entries.find((e) => {
    const where = nativeLibraryPath(e.name);
    return where !== undefined && e.name.startsWith('lib/') && (SIXTEEN_KB_ABIS as readonly string[]).includes(where.abi);
  });
}
