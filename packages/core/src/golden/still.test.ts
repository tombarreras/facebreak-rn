import { describe, expect, it } from '@jest/globals';

import { describeProperty, stillPropertyProblem } from './still.ts';

describe('still-image properties (009 FR-028)', () => {
  it.each([
    [{ orientation: 6 }, { decodable: true, orientation: 6 }],
    [{ minPixels: 50_000_000 }, { decodable: true, pixels: 8700 * 5800 }],
    [{ alpha: true as const }, { decodable: true, alpha: true }],
    [{ undecodable: true as const }, { decodable: false }],
    [{ faces: 2 }, { decodable: true, faces: 2 }],
  ])('%j holds for %j', (property, measured) => {
    expect(stillPropertyProblem('still/x', property, measured)).toBeUndefined();
  });

  it.each([
    ['still/transparent', { alpha: true as const }, { decodable: true, alpha: false }, 'still/transparent: expected alpha, found no alpha channel'],
    ['still/exif-6', { orientation: 6 }, { decodable: true }, 'still/exif-6: expected orientation 6, found no EXIF orientation'],
    ['still/exif-6', { orientation: 6 }, { decodable: true, orientation: 1 }, 'still/exif-6: expected orientation 6, found orientation 1'],
    ['still/50mp', { minPixels: 50_000_000 }, { decodable: true, pixels: 1000 }, 'still/50mp: expected at least 50000000 pixels, found 1000 pixels'],
    ['still/corrupt', { undecodable: true as const }, { decodable: true }, 'still/corrupt: expected an undecodable file, found a decodable image'],
    ['still/two-faces', { faces: 2 }, { decodable: true }, 'still/two-faces: expected 2 faces, found no face census'],
    ['still/two-faces', { faces: 2 }, { decodable: true, faces: 1 }, 'still/two-faces: expected 2 faces, found 1 faces'],
    ['still/exif-1', { orientation: 1 }, { decodable: false }, 'still/exif-1: expected orientation 1, found an undecodable file'],
  ])('%s fails with the measured value', (id, property, measured, message) => {
    expect(stillPropertyProblem(id, property, measured)).toBe(message);
  });

  it('describes each property', () => {
    expect(describeProperty({ faces: 0 })).toBe('0 faces');
  });
});
