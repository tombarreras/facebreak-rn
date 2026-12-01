// ZIP central-directory reader for the 16 KB page-size check (009 R-1, contracts/native-16kb.md):
// entry names, storage method, sizes and the offset of each entry's data in the archive. ZIP64 is
// supported. Bytes in, entries out: no Node, React Native or Expo import.
import { NativeFormatError } from './elf.ts';

export interface ZipEntry {
  readonly name: string;
  /** 0 = STORED, 8 = DEFLATED. */
  readonly method: number;
  /** Offset of the entry's (possibly compressed) data from the start of the archive. */
  readonly dataOffset: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
}

export const ZIP_STORED = 0;
export const ZIP_DEFLATED = 8;

const EOCD = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_EOCD = 0x06064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX32 = 0xffffffff;
const MAX16 = 0xffff;

function u64(dv: DataView, offset: number): number {
  const value = dv.getBigUint64(offset, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new NativeFormatError(`ZIP64 value at ${offset} is too large`);
  return Number(value);
}

function decodeName(bytes: Uint8Array): string {
  // Names in APKs, AABs and AARs are ASCII paths; decode UTF-8 by hand to stay free of globals.
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] ?? 0;
    if (b < 0x80) out += String.fromCharCode(b);
    else if (b >= 0xc0 && b < 0xe0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 0x1f) << 6) | ((bytes[++i] ?? 0) & 0x3f));
    } else if (b >= 0xe0 && b < 0xf0 && i + 2 < bytes.length) {
      out += String.fromCharCode(((b & 0x0f) << 12) | (((bytes[++i] ?? 0) & 0x3f) << 6) | ((bytes[++i] ?? 0) & 0x3f));
    } else out += '�';
  }
  return out;
}

function findEocd(dv: DataView): number {
  const min = Math.max(0, dv.byteLength - 22 - MAX16);
  for (let at = dv.byteLength - 22; at >= min; at--) {
    if (dv.getUint32(at, true) === EOCD) return at;
  }
  throw new NativeFormatError('not a ZIP file (no end of central directory record)');
}

/** Lists every entry of a ZIP archive (APK, AAB or AAR) from its central directory. */
export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) throw new NativeFormatError('not a ZIP file (too short)');
  const eocd = findEocd(dv);
  let count = dv.getUint16(eocd + 10, true);
  let cdOffset = dv.getUint32(eocd + 16, true);
  if (count === MAX16 || cdOffset === MAX32) {
    const locator = eocd - 20;
    if (locator < 0 || dv.getUint32(locator, true) !== ZIP64_LOCATOR) throw new NativeFormatError('ZIP64 locator missing');
    const z64 = u64(dv, locator + 8);
    if (z64 + 56 > bytes.length || dv.getUint32(z64, true) !== ZIP64_EOCD) throw new NativeFormatError('ZIP64 end of central directory missing');
    count = u64(dv, z64 + 32);
    cdOffset = u64(dv, z64 + 48);
  }
  const entries: ZipEntry[] = [];
  let at = cdOffset;
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || dv.getUint32(at, true) !== CENTRAL) throw new NativeFormatError(`bad central directory entry ${i}`);
    const method = dv.getUint16(at + 10, true);
    let compressedSize = dv.getUint32(at + 20, true);
    let uncompressedSize = dv.getUint32(at + 24, true);
    const nameLength = dv.getUint16(at + 28, true);
    const extraLength = dv.getUint16(at + 30, true);
    const commentLength = dv.getUint16(at + 32, true);
    let localOffset = dv.getUint32(at + 42, true);
    const name = decodeName(bytes.subarray(at + 46, at + 46 + nameLength));
    // ZIP64 extended information (header 0x0001): the 64-bit values of the fields set to 0xFFFFFFFF.
    let extra = at + 46 + nameLength;
    const extraEnd = extra + extraLength;
    while (extra + 4 <= extraEnd) {
      const id = dv.getUint16(extra, true);
      const size = dv.getUint16(extra + 2, true);
      if (id === 0x0001) {
        let field = extra + 4;
        if (uncompressedSize === MAX32) {
          uncompressedSize = u64(dv, field);
          field += 8;
        }
        if (compressedSize === MAX32) {
          compressedSize = u64(dv, field);
          field += 8;
        }
        if (localOffset === MAX32) localOffset = u64(dv, field);
      }
      extra += 4 + size;
    }
    if (localOffset + 30 > bytes.length || dv.getUint32(localOffset, true) !== LOCAL) throw new NativeFormatError(`bad local header for ${name}`);
    const dataOffset = localOffset + 30 + dv.getUint16(localOffset + 26, true) + dv.getUint16(localOffset + 28, true);
    entries.push({ name, method, dataOffset, compressedSize, uncompressedSize });
    at = extraEnd + commentLength;
  }
  return entries;
}

/** The raw (possibly compressed) bytes of an entry. */
export function entryData(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  return bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize);
}
