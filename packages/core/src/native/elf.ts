// ELF program-header reader for the 16 KB page-size check (009 R-1, contracts/native-16kb.md).
// Bytes in, alignments out: no Node, React Native or Expo import.

/** A file that is not what the 16 KB check expected (bad ELF or ZIP structure). */
export class NativeFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NativeFormatError';
  }
}

export interface ElfLoadInfo {
  readonly elfClass: 32 | 64;
  /** `p_align` of every PT_LOAD segment, in program-header order. */
  readonly loadAligns: readonly number[];
}

export const PT_LOAD = 1;

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function u64(dv: DataView, offset: number, little: boolean): number {
  const value = dv.getBigUint64(offset, little);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new NativeFormatError(`64-bit value at ${offset} is too large`);
  return Number(value);
}

/** Reads the `p_align` of every PT_LOAD segment of a 32- or 64-bit ELF file. */
export function readElfLoadAligns(bytes: Uint8Array): ElfLoadInfo {
  if (bytes.length < 0x34 || bytes[0] !== 0x7f || bytes[1] !== 0x45 || bytes[2] !== 0x4c || bytes[3] !== 0x46) {
    throw new NativeFormatError('not an ELF file (bad magic)');
  }
  const elfClass = bytes[4] === 1 ? 32 : bytes[4] === 2 ? 64 : undefined;
  if (elfClass === undefined) throw new NativeFormatError(`unknown ELF class ${String(bytes[4])}`);
  const little = bytes[5] === 1 ? true : bytes[5] === 2 ? false : undefined;
  if (little === undefined) throw new NativeFormatError(`unknown ELF data encoding ${String(bytes[5])}`);
  const dv = view(bytes);
  const is64 = elfClass === 64;
  if (is64 && bytes.length < 0x40) throw new NativeFormatError('truncated ELF header');
  const phoff = is64 ? u64(dv, 0x20, little) : dv.getUint32(0x1c, little);
  const phentsize = dv.getUint16(is64 ? 0x36 : 0x2a, little);
  const phnum = dv.getUint16(is64 ? 0x38 : 0x2c, little);
  const minEntry = is64 ? 56 : 32;
  if (phnum > 0 && phentsize < minEntry) throw new NativeFormatError(`program header entry size ${phentsize} < ${minEntry}`);
  if (phoff + phnum * phentsize > bytes.length) throw new NativeFormatError('truncated program headers');
  const loadAligns: number[] = [];
  for (let i = 0; i < phnum; i++) {
    const at = phoff + i * phentsize;
    if (dv.getUint32(at, little) !== PT_LOAD) continue;
    loadAligns.push(is64 ? u64(dv, at + 48, little) : dv.getUint32(at + 28, little));
  }
  return { elfClass, loadAligns };
}
