import { describe, expect, it } from '@jest/globals';

import { NativeFormatError } from './elf.ts';
import { alignedExtra, makeZip } from './test-data.ts';
import { entryData, listZipEntries } from './zip.ts';

const data = (n: number, fill = 7) => new Uint8Array(n).fill(fill);

describe('listZipEntries', () => {
  it('lists name, method, sizes and the data offset computed from the local header', () => {
    const zip = makeZip([
      { name: 'AndroidManifest.xml', data: data(10) },
      { name: 'lib/x86_64/liba.so', data: data(20, 9), method: 8, extra: 5 },
    ]);
    const entries = listZipEntries(zip);
    expect(entries).toEqual([
      { name: 'AndroidManifest.xml', method: 0, dataOffset: 30 + 19, compressedSize: 10, uncompressedSize: 10 },
      { name: 'lib/x86_64/liba.so', method: 8, dataOffset: 30 + 19 + 10 + 30 + 18 + 5, compressedSize: 20, uncompressedSize: 20 },
    ]);
    const second = entries[1];
    expect(second && entryData(zip, second)).toEqual(data(20, 9));
  });

  it('reports a 16 KB-aligned offset when the local extra field pads it', () => {
    const name = 'lib/arm64-v8a/libb.so';
    const [entry] = listZipEntries(makeZip([{ name, data: data(4), extra: alignedExtra(name) }]));
    expect(entry?.dataOffset).toBe(16384);
  });

  it('reads a ZIP64 end of central directory', () => {
    const entries = listZipEntries(makeZip([{ name: 'a', data: data(3) }, { name: 'b', data: data(4) }], { zip64: true }));
    expect(entries.map((e) => [e.name, e.compressedSize])).toEqual([
      ['a', 3],
      ['b', 4],
    ]);
  });

  it('throws NativeFormatError for something that is not a ZIP', () => {
    expect(() => listZipEntries(data(100))).toThrow(NativeFormatError);
    expect(() => listZipEntries(data(3))).toThrow(/too short/);
  });
});
