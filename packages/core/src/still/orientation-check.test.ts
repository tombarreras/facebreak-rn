import { describe, expect, it } from '@jest/globals';

import { bytesToHex, hexToBytes, maxChannelDifference, parseStillOrientationResults, STILL_ORIENTATION_FIXTURES } from './orientation-check.ts';

const valid = {
  version: 1,
  kind: 'still-orientation',
  platform: 'android',
  appVariant: 'test',
  startedAt: '2026-01-01T00:00:00.000Z',
  finishedAt: '2026-01-01T00:00:01.000Z',
  error: null,
  results: [
    {
      fixtureId: 'still/exif-1',
      width: 1,
      height: 2,
      rgbaHex: '0011223344556677',
    },
  ],
};

describe('still orientation device results', () => {
  it('names exif-1 to exif-8', () => {
    expect(STILL_ORIENTATION_FIXTURES).toEqual(['still/exif-1', 'still/exif-2', 'still/exif-3', 'still/exif-4', 'still/exif-5', 'still/exif-6', 'still/exif-7', 'still/exif-8']);
  });

  it('round-trips bytes through hex', () => {
    const bytes = Uint8Array.from([0, 1, 15, 16, 127, 255]);
    expect(bytesToHex(bytes)).toBe('00010f107fff');
    expect(hexToBytes('00010f107fff')).toEqual(bytes);
    expect(() => hexToBytes('abc')).toThrow(/hex/);
    expect(() => hexToBytes('ZZ')).toThrow(/hex/);
  });

  it('measures the largest channel difference', () => {
    expect(maxChannelDifference(Uint8Array.from([1, 2, 3]), Uint8Array.from([1, 30, 0]))).toBe(28);
    expect(maxChannelDifference(Uint8Array.from([1]), Uint8Array.from([1, 2]))).toBe(Infinity);
  });

  it('parses a valid file and rejects malformed ones', () => {
    expect(parseStillOrientationResults(valid)).toEqual(valid);
    expect(() => parseStillOrientationResults({ ...valid, kind: 'golden' })).toThrow(/kind/);
    expect(() => parseStillOrientationResults({ ...valid, platform: 'web' })).toThrow(/platform/);
    expect(() => parseStillOrientationResults({ ...valid, error: 3 })).toThrow(/error/);
    expect(() =>
      parseStillOrientationResults({
        ...valid,
        results: [{ fixtureId: 'x', width: 1, height: 1, rgbaHex: '00' }],
      }),
    ).toThrow(/1x1 RGBA/);
    expect(() =>
      parseStillOrientationResults({
        ...valid,
        results: [{ fixtureId: 'x', width: 0, height: 1, rgbaHex: '' }],
      }),
    ).toThrow(/results\[0\]/);
    expect(() => parseStillOrientationResults(null)).toThrow(/object/);
  });
});
