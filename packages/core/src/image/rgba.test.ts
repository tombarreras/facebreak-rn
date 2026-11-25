/// <reference types="node" />
// The test compares with Node's crypto; the implementation may not import it (research A-30).
import { createHash, randomBytes } from 'node:crypto';

import { describe, expect, it } from '@jest/globals';

import { assertRgba, pixelAt, rgbaLength, rgbaToRgb, sha256Hex, toHex, utf8Bytes } from './rgba.ts';

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

describe('sha256Hex (FIPS 180-4 vectors)', () => {
  it('hashes the empty message', () => {
    expect(sha256Hex(new Uint8Array(0))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('hashes "abc"', () => {
    expect(sha256Hex(ascii('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('hashes the 448-bit two-block message', () => {
    expect(sha256Hex(ascii('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('hashes one million "a"', () => {
    expect(sha256Hex(new Uint8Array(1_000_000).fill(0x61))).toBe(
      'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
    );
  });

  it.each([55, 56, 63, 64, 65, 119, 120])('agrees with node:crypto at the padding boundary of %d bytes', (length) => {
    const bytes = new Uint8Array(length).map((_, i) => (i * 31 + 7) & 0xff);
    expect(sha256Hex(bytes)).toBe(createHash('sha256').update(bytes).digest('hex'));
  });

  it('agrees with node:crypto on random buffers', () => {
    for (let i = 0; i < 25; i++) {
      const bytes = new Uint8Array(randomBytes(Math.floor(Math.random() * 5000)));
      expect(sha256Hex(bytes)).toBe(createHash('sha256').update(bytes).digest('hex'));
    }
  });
});

describe('RGBA helpers', () => {
  const image = { width: 2, height: 1, data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) };

  it('computes the RGBA length', () => {
    expect(rgbaLength(3, 2)).toBe(24);
  });

  it('reads a pixel', () => {
    expect(pixelAt(image, 1, 0)).toEqual([5, 6, 7, 8]);
  });

  it('drops alpha', () => {
    expect([...rgbaToRgb(image.data)]).toEqual([1, 2, 3, 5, 6, 7]);
    expect(() => rgbaToRgb(new Uint8Array(5))).toThrow();
  });

  it('checks the data length against the size', () => {
    expect(() => assertRgba(image)).not.toThrow();
    expect(() => assertRgba({ ...image, width: 3 })).toThrow(/does not match/);
    expect(() => assertRgba({ ...image, width: 0 })).toThrow(/size/);
  });

  it('formats hex', () => {
    expect(toHex(new Uint8Array([0, 15, 255]))).toBe('000fff');
  });

  it('encodes UTF-8 like Node', () => {
    for (const text of ['', 'abc', 'é', '€', '𝄞 music', 'Ä/ß/中']) {
      expect([...utf8Bytes(text)]).toEqual([...Buffer.from(text, 'utf8')]);
    }
  });
});
