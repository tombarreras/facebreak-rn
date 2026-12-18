// Reads labels.txt from TFLite metadata: a zip archive appended to the model (research A-31).
// A minimal central-directory reader; only stored (uncompressed) entries are supported, which is
// what every shipped model uses.

import type { ModelName } from './model-names.ts';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const COMPRESSION_NAMES: Record<number, string> = { 0: 'stored', 8: 'deflate', 9: 'deflate64', 12: 'bzip2', 14: 'lzma' };

export class LabelsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LabelsError';
  }
}

function u16(b: Uint8Array, o: number): number {
  return (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8);
}

function u32(b: Uint8Array, o: number): number {
  return ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16) | ((b[o + 3] ?? 0) << 24)) >>> 0;
}

/** Decodes UTF-8 without platform globals (core has no TextDecoder). */
export function decodeUtf8(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b0 = bytes[i] ?? 0;
    let code: number;
    if (b0 < 0x80) {
      code = b0;
      i += 1;
    } else if (b0 >= 0xc0 && b0 < 0xe0) {
      code = ((b0 & 0x1f) << 6) | ((bytes[i + 1] ?? 0) & 0x3f);
      i += 2;
    } else if (b0 >= 0xe0 && b0 < 0xf0) {
      code = ((b0 & 0x0f) << 12) | (((bytes[i + 1] ?? 0) & 0x3f) << 6) | ((bytes[i + 2] ?? 0) & 0x3f);
      i += 3;
    } else {
      code =
        ((b0 & 0x07) << 18) |
        (((bytes[i + 1] ?? 0) & 0x3f) << 12) |
        (((bytes[i + 2] ?? 0) & 0x3f) << 6) |
        ((bytes[i + 3] ?? 0) & 0x3f);
      i += 4;
    }
    out += String.fromCodePoint(code);
  }
  return out;
}

export interface ZipEntry {
  readonly name: string;
  readonly method: number;
  readonly compressedSize: number;
  readonly localHeaderOffset: number;
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const min = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= min; i--) {
    if (u32(bytes, i) === EOCD_SIGNATURE) return i;
  }
  return -1;
}

/** Lists the entries of the zip archive at the end of `bytes`. */
export function readZipEntries(bytes: Uint8Array): { entries: ZipEntry[]; zipStart: number } {
  const eocd = findEndOfCentralDirectory(bytes);
  if (eocd < 0) throw new LabelsError('model has no metadata archive (no zip end-of-central-directory record)');
  const count = u16(bytes, eocd + 10);
  const cdSize = u32(bytes, eocd + 12);
  const cdOffset = u32(bytes, eocd + 16);
  const cdStart = eocd - cdSize;
  // Offsets in the archive are relative to where the zip starts inside the model file.
  const zipStart = cdStart - cdOffset;
  const entries: ZipEntry[] = [];
  let p = cdStart;
  for (let k = 0; k < count; k++) {
    if (u32(bytes, p) !== CENTRAL_SIGNATURE) throw new LabelsError('corrupt metadata archive (bad central directory entry)');
    const method = u16(bytes, p + 10);
    const compressedSize = u32(bytes, p + 20);
    const nameLength = u16(bytes, p + 28);
    const extraLength = u16(bytes, p + 30);
    const commentLength = u16(bytes, p + 32);
    const localHeaderOffset = u32(bytes, p + 42);
    const name = decodeUtf8(bytes.subarray(p + 46, p + 46 + nameLength));
    entries.push({ name, method, compressedSize, localHeaderOffset });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return { entries, zipStart };
}

/** The bytes of a stored entry. */
export function readStoredEntry(bytes: Uint8Array, entry: ZipEntry, zipStart: number): Uint8Array {
  if (entry.method !== 0) {
    const method = COMPRESSION_NAMES[entry.method] ?? `method ${entry.method}`;
    throw new LabelsError(`${entry.name} uses unsupported compression ${method} (only stored entries are supported)`);
  }
  const local = zipStart + entry.localHeaderOffset;
  if (u32(bytes, local) !== LOCAL_SIGNATURE) throw new LabelsError(`corrupt metadata archive (bad local header for ${entry.name})`);
  const nameLength = u16(bytes, local + 26);
  const extraLength = u16(bytes, local + 28);
  const start = local + 30 + nameLength + extraLength;
  return bytes.subarray(start, start + entry.compressedSize);
}

/**
 * The labels of a TFLite model, in output-tensor order, read from its embedded labels.txt.
 * Like the native FileUtil.loadLabels, blank lines are skipped.
 */
export function extractLabels(modelBytes: Uint8Array): string[] {
  const { entries, zipStart } = readZipEntries(modelBytes);
  const entry = entries.find((e) => e.name === 'labels.txt' || e.name.endsWith('/labels.txt'));
  if (!entry) throw new LabelsError(`model metadata has no labels.txt (entries: ${entries.map((e) => e.name).join(', ') || 'none'})`);
  const text = decodeUtf8(readStoredEntry(modelBytes, entry, zipStart));
  return text
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.trim() !== '');
}

/**
 * AgeModel5's labels in output-tensor order (golden/models.lock.json): "1" to "100" and "Infant",
 * sorted as strings. The Age display rule breaks score ties in this order (002 research A-8).
 */
export const AGE_MODEL5_LABELS: readonly string[] = ['Infant', ...Array.from({ length: 100 }, (_, i) => String(i + 1))].sort();

/**
 * Every model's labels in output-tensor order, copied from golden/models.lock.json (a repo test
 * checks they stay equal). Display rules build score vectors and break ties in this order (FR-010).
 */
export const MODEL_LABELS: Readonly<Record<ModelName, readonly string[]>> = {
  AgeModel5: AGE_MODEL5_LABELS,
  AncestryModel9: ['Central and South America', 'China', 'East Africa (Somalia, Kenya, Ethiopia, Eritrea)', 'Eastern Europe (Poland, Czech Republic, Romania, Bulgaria, Russia)', 'England', 'Ireland, Scotland and Wales', 'Japan and Korea', 'North Africa and the Middle East', 'North America', 'North India', 'Polynesia', 'Scandinavia', 'South India', 'Southeast Asia (Vietnam, Cambodia, Thailand, Indonesia)', 'Southern Europe (Spain, Italy, Greece and the Balkans)', 'West Africa (Nigeria, Ghana, Congo, Angola, Namibia)', 'Western Europe (France and Germany)'],
  CharacterFlawsModel3: ['Bossy', 'Confused', 'Cranky', 'Flirty', 'Grumpy', 'Impulsive', 'Irritating', 'Lazy', 'Melodramatic', 'Pompous', 'Proud', 'Rebellious', 'Spoiled', 'Timid', 'Uninhibited', 'Vain', 'Wild'],
  CharacterModel4: ['Adorable', 'Angelic', 'Beautiful', 'Compassionate', 'Creative', 'Free Spirited', 'Honest', 'Kind', 'Naturally Beautiful', 'Passionate', 'Resourceful', 'Responsible', 'Rugged', 'Strong', 'Virtuous', 'Wise'],
  EmotionsModel1600: ['Angry', 'Disgusted', 'Happy', 'Sad', 'Scared', 'Serious', 'Silly', 'Stern', 'Surprised', 'Suspicious'],
  EyeColorModel3: ['Blue Eyes', 'Brown Eyes', 'Closed Eyes', 'Green Eyes', 'Grey Eyes'],
  EyebrowsModel: ['Medium Eyebrows', 'No Eyebrows', 'Thick Eyebrows', 'Thin Eyebrows'],
  FaceShapeModel1000d: ['Diamond', 'Heart', 'Oblong', 'Oval', 'Pear', 'Round', 'Square'],
  FeaturesFaceModel5: ['Bindi', 'Clear', 'Earrings', 'Glasses', 'Sunglasses'],
  GenderModel2: ['Female', 'Male'],
  HairColorModel8: ['Bald', 'Black', 'Blond', 'Blue', 'Brown', 'Green', 'Grey', 'Neon Red', 'Orange', 'Pink', 'Purple', 'Red', 'White', 'Yellow'],
  HairStyleModel4: ['Afro', 'Bald', 'Bob', 'Braided Pig Tails', 'Braids', 'Buzz Cut', 'Curly', 'Hair Bun', 'Head Covered', 'Long', "Men's Medium", 'Mohawk', 'Mullet', 'Pig Tails', 'Pixie', "Women's Medium", "Women's Short"],
  HeadwearModel3: ['Baseball Cap', 'Clear', 'Cowboy Hat', 'Hat', 'Headscarf'],
  JawModel5: ['Acne', 'Beard', 'Clear', 'Dark Lips', 'Dimples', 'Freckles', 'Full Lips', 'Goatee', 'Mask', 'Moustache', 'Pink Lips', 'Red Lips', 'Stubble'],
};
