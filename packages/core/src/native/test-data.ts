// Synthetic ELF and ZIP files for the native tests (test-only helpers).

export interface Segment {
  readonly type: number;
  readonly align: number;
}

/** A minimal little-endian ELF file with the given program headers. */
export function makeElf(elfClass: 32 | 64, segments: readonly Segment[]): Uint8Array {
  const is64 = elfClass === 64;
  const ehsize = is64 ? 64 : 52;
  const phentsize = is64 ? 56 : 32;
  const bytes = new Uint8Array(ehsize + phentsize * segments.length);
  const dv = new DataView(bytes.buffer);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, is64 ? 2 : 1, 1, 1]);
  dv.setUint16(16, 3, true); // ET_DYN
  if (is64) {
    dv.setBigUint64(0x20, BigInt(ehsize), true);
    dv.setUint16(0x36, phentsize, true);
    dv.setUint16(0x38, segments.length, true);
  } else {
    dv.setUint32(0x1c, ehsize, true);
    dv.setUint16(0x2a, phentsize, true);
    dv.setUint16(0x2c, segments.length, true);
  }
  segments.forEach((s, i) => {
    const at = ehsize + i * phentsize;
    dv.setUint32(at, s.type, true);
    if (is64) dv.setBigUint64(at + 48, BigInt(s.align), true);
    else dv.setUint32(at + 28, s.align, true);
  });
  return bytes;
}

export interface ZipInput {
  readonly name: string;
  readonly data: Uint8Array;
  /** 0 STORED (default) or 8 DEFLATED (data is used as-is: the tests never inflate). */
  readonly method?: number;
  /** Bytes of local-header extra field (padding), to move the data offset. */
  readonly extra?: number;
}

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

/** A ZIP archive; with `zip64`, the end of central directory uses the ZIP64 records. */
export function makeZip(entries: readonly ZipInput[], options: { readonly zip64?: boolean } = {}): Uint8Array {
  const parts: Uint8Array[] = [];
  let offset = 0;
  const central: Uint8Array[] = [];
  for (const entry of entries) {
    const name = ascii(entry.name);
    const extra = entry.extra ?? 0;
    const local = new Uint8Array(30 + name.length + extra);
    const ldv = new DataView(local.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(8, entry.method ?? 0, true);
    ldv.setUint32(18, entry.data.length, true);
    ldv.setUint32(22, entry.data.length, true);
    ldv.setUint16(26, name.length, true);
    ldv.setUint16(28, extra, true);
    local.set(name, 30);
    const cd = new Uint8Array(46 + name.length);
    const cdv = new DataView(cd.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(10, entry.method ?? 0, true);
    cdv.setUint32(20, entry.data.length, true);
    cdv.setUint32(24, entry.data.length, true);
    cdv.setUint16(28, name.length, true);
    cdv.setUint32(42, offset, true);
    cd.set(name, 46);
    central.push(cd);
    parts.push(local, entry.data);
    offset += local.length + entry.data.length;
  }
  const cdOffset = offset;
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  parts.push(...central);
  offset += cdSize;
  if (options.zip64) {
    const z64 = new Uint8Array(56);
    const zdv = new DataView(z64.buffer);
    zdv.setUint32(0, 0x06064b50, true);
    zdv.setBigUint64(24, BigInt(entries.length), true);
    zdv.setBigUint64(32, BigInt(entries.length), true);
    zdv.setBigUint64(40, BigInt(cdSize), true);
    zdv.setBigUint64(48, BigInt(cdOffset), true);
    const locator = new Uint8Array(20);
    const ldv = new DataView(locator.buffer);
    ldv.setUint32(0, 0x07064b50, true);
    ldv.setBigUint64(8, BigInt(offset), true);
    parts.push(z64, locator);
  }
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, options.zip64 ? 0xffff : entries.length, true);
  edv.setUint16(10, options.zip64 ? 0xffff : entries.length, true);
  edv.setUint32(12, options.zip64 ? 0xffffffff : cdSize, true);
  edv.setUint32(16, options.zip64 ? 0xffffffff : cdOffset, true);
  parts.push(eocd);
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Local-header extra length that puts the data of an entry named `name` at a multiple of 16384. */
export function alignedExtra(name: string, startOffset = 0): number {
  const header = startOffset + 30 + name.length;
  return (16384 - (header % 16384)) % 16384;
}
