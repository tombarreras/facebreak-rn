import { describe, expect, it } from '@jest/globals';

import { utf8Bytes } from '../image/rgba.ts';
import { AGE_MODEL5_LABELS, decodeUtf8, extractLabels, LabelsError, MODEL_LABELS } from './labels.ts';
import { MODEL_NAMES } from './model-names.ts';

/** Builds a zip archive (stored or "deflate"-flagged entries) the way TFLite metadata appends one. */
function zip(entries: { name: string; data: Uint8Array; method?: number }[]): Uint8Array {
  const parts: number[] = [];
  const central: number[] = [];
  const u16 = (arr: number[], v: number) => arr.push(v & 0xff, (v >>> 8) & 0xff);
  const u32 = (arr: number[], v: number) => arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
  for (const entry of entries) {
    const name = utf8Bytes(entry.name);
    const offset = parts.length;
    u32(parts, 0x04034b50);
    u16(parts, 20);
    u16(parts, 0);
    u16(parts, entry.method ?? 0);
    u16(parts, 0);
    u16(parts, 0);
    u32(parts, 0);
    u32(parts, entry.data.length);
    u32(parts, entry.data.length);
    u16(parts, name.length);
    u16(parts, 0);
    parts.push(...name, ...entry.data);
    u32(central, 0x02014b50);
    u16(central, 20);
    u16(central, 20);
    u16(central, 0);
    u16(central, entry.method ?? 0);
    u16(central, 0);
    u16(central, 0);
    u32(central, 0);
    u32(central, entry.data.length);
    u32(central, entry.data.length);
    u16(central, name.length);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u32(central, 0);
    u32(central, offset);
    central.push(...name);
  }
  const cdOffset = parts.length;
  const eocd: number[] = [];
  u32(eocd, 0x06054b50);
  u16(eocd, 0);
  u16(eocd, 0);
  u16(eocd, entries.length);
  u16(eocd, entries.length);
  u32(eocd, central.length);
  u32(eocd, cdOffset);
  u16(eocd, 0);
  return Uint8Array.from([...parts, ...central, ...eocd]);
}

function model(archive: Uint8Array): Uint8Array {
  const flatbuffer = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) & 0xff);
  const out = new Uint8Array(flatbuffer.length + archive.length);
  out.set(flatbuffer);
  out.set(archive, flatbuffer.length);
  return out;
}

describe('extractLabels', () => {
  it('returns the labels in file order from labels.txt appended to the model', () => {
    const bytes = model(zip([{ name: 'labels.txt', data: utf8Bytes('Bossy\nConfused\nVain\n') }]));
    expect(extractLabels(bytes)).toEqual(['Bossy', 'Confused', 'Vain']);
  });

  it('trims a trailing blank line and CRLF line endings', () => {
    const bytes = model(zip([{ name: 'labels.txt', data: utf8Bytes('1\r\n10\r\n100\r\n\r\n') }]));
    expect(extractLabels(bytes)).toEqual(['1', '10', '100']);
  });

  it('finds labels.txt among other entries and keeps UTF-8 labels', () => {
    const bytes = model(
      zip([
        { name: 'vocab.txt', data: utf8Bytes('x') },
        { name: 'labels.txt', data: utf8Bytes('Café\nNaïve\n') },
      ]),
    );
    expect(extractLabels(bytes)).toEqual(['Café', 'Naïve']);
  });

  it('gives a clear error for a model with no labels.txt', () => {
    expect(() => extractLabels(model(zip([{ name: 'other.txt', data: utf8Bytes('x') }])))).toThrow(/no labels.txt/);
    expect(() => extractLabels(new Uint8Array(100))).toThrow(LabelsError);
  });

  it('names an unsupported compression method', () => {
    const bytes = model(zip([{ name: 'labels.txt', data: utf8Bytes('x'), method: 8 }]));
    expect(() => extractLabels(bytes)).toThrow(/deflate/);
  });
});

describe('decodeUtf8', () => {
  it('round-trips multi-byte characters', () => {
    for (const text of ['abc', 'é', '€', '𝄞', '中文']) expect(decodeUtf8(utf8Bytes(text))).toBe(text);
  });
});

describe('MODEL_LABELS (data-model.md MODEL_LABELS)', () => {
  it('has a non-empty list of unique labels for each of the 14 models', () => {
    expect(Object.keys(MODEL_LABELS).sort()).toEqual([...MODEL_NAMES].sort());
    for (const model of MODEL_NAMES) {
      const labels = MODEL_LABELS[model];
      expect(labels.length).toBeGreaterThan(0);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  it('keeps AGE_MODEL5_LABELS as an alias of the AgeModel5 entry', () => {
    expect(AGE_MODEL5_LABELS).toBe(MODEL_LABELS.AgeModel5);
  });
});
