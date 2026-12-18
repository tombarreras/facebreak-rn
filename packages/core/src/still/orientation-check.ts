// The device step of 004 SC-005 (contracts/test-launch.md § Jest coverage; tasks T085): the test build,
// launched with mode=golden goldenLevel=still, runs prepareImage on still/exif-1 … exif-8 and writes the
// upright pixels of each working copy to golden-results.json; the golden-device still mode compares a
// 16 x 16 thumbnail of each with the host's EXIF-aware decode (max channel difference <= 24).
import type { GoldenPlatform } from '../golden/schemas.ts';

export const STILL_ORIENTATION_FIXTURES: readonly string[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `still/exif-${n}`);
export const STILL_ORIENTATION_THUMB = 16;
export const STILL_ORIENTATION_MAX_DIFFERENCE = 24;

export interface StillOrientationEntry {
  readonly fixtureId: string;
  /** The working copy's upright size. */
  readonly width: number;
  readonly height: number;
  /** RGBA8 of the working copy at its own size, as lower-case hex. */
  readonly rgbaHex: string;
}

export interface StillOrientationResults {
  readonly version: 1;
  readonly kind: 'still-orientation';
  readonly platform: GoldenPlatform;
  readonly appVariant: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly error: string | null;
  readonly results: readonly StillOrientationEntry[];
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/.test(hex)) throw new Error('not lower-case hex of whole bytes');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** The largest absolute difference between corresponding bytes; Infinity when the lengths differ. */
export function maxChannelDifference(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return Infinity;
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs((a[i] ?? 0) - (b[i] ?? 0)));
  return max;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const positiveInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0;

/** Validates a still-orientation golden-results.json; throws with the first problem. */
export function parseStillOrientationResults(value: unknown): StillOrientationResults {
  if (!isRecord(value)) throw new Error('still-orientation results: not an object');
  if (value.version !== 1) throw new Error('still-orientation results: version must be 1');
  if (value.kind !== 'still-orientation') throw new Error('still-orientation results: kind must be still-orientation');
  if (value.platform !== 'android' && value.platform !== 'ios') throw new Error('still-orientation results: platform must be android or ios');
  for (const key of ['appVariant', 'startedAt', 'finishedAt'] as const) {
    if (typeof value[key] !== 'string') throw new Error(`still-orientation results: ${key} must be a string`);
  }
  if (value.error !== null && typeof value.error !== 'string') throw new Error('still-orientation results: error must be a string or null');
  if (!Array.isArray(value.results)) throw new Error('still-orientation results: results must be an array');
  const results = (value.results as unknown[]).map((entry, index): StillOrientationEntry => {
    if (!isRecord(entry) || typeof entry.fixtureId !== 'string' || !positiveInt(entry.width) || !positiveInt(entry.height) || typeof entry.rgbaHex !== 'string') {
      throw new Error(`still-orientation results: results[${index}] needs fixtureId, width, height and rgbaHex`);
    }
    if (entry.rgbaHex.length !== entry.width * entry.height * 8) {
      throw new Error(`still-orientation results: results[${index}] rgbaHex is not ${entry.width}x${entry.height} RGBA`);
    }
    return {
      fixtureId: entry.fixtureId,
      width: entry.width,
      height: entry.height,
      rgbaHex: entry.rgbaHex,
    };
  });
  return {
    version: 1,
    kind: 'still-orientation',
    platform: value.platform,
    appVariant: value.appVariant as string,
    startedAt: value.startedAt as string,
    finishedAt: value.finishedAt as string,
    error: value.error,
    results,
  };
}
