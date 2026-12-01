// Still-image fixture properties (009 FR-027 - FR-030, data-model.md Fixture.property, research R-11).
// The scripts measure a file with sharp; this module decides whether it has its declared property.
import type { StillProperty } from './schemas.ts';

/** What was measured on a still-image file (and, for faces, in the census). */
export interface MeasuredStill {
  /** False when the image could not be decoded. */
  readonly decodable: boolean;
  /** The EXIF orientation tag, if any. */
  readonly orientation?: number;
  /** Width times height. */
  readonly pixels?: number;
  /** True when the image has an alpha channel. */
  readonly alpha?: boolean;
  /** Faces in the census of the pipeline fixture that shares the file. */
  readonly faces?: number;
}

export function describeProperty(property: StillProperty): string {
  if ('orientation' in property) return `orientation ${property.orientation}`;
  if ('minPixels' in property) return `at least ${property.minPixels} pixels`;
  if ('alpha' in property) return 'alpha';
  if ('undecodable' in property) return 'an undecodable file';
  return `${property.faces} faces`;
}

function found(property: StillProperty, measured: MeasuredStill): string {
  if ('undecodable' in property) return 'a decodable image';
  if (!measured.decodable) return 'an undecodable file';
  if ('orientation' in property) return measured.orientation === undefined ? 'no EXIF orientation' : `orientation ${measured.orientation}`;
  if ('minPixels' in property) return `${measured.pixels ?? 0} pixels`;
  if ('alpha' in property) return measured.alpha ? 'an alpha channel' : 'no alpha channel';
  return measured.faces === undefined ? 'no face census' : `${measured.faces} faces`;
}

function holds(property: StillProperty, measured: MeasuredStill): boolean {
  if ('undecodable' in property) return !measured.decodable;
  if (!measured.decodable) return false;
  if ('orientation' in property) return measured.orientation === property.orientation;
  if ('minPixels' in property) return (measured.pixels ?? 0) >= property.minPixels;
  if ('alpha' in property) return measured.alpha === true;
  return measured.faces === property.faces;
}

/** `<fixture>: expected <property>, found <measured>`, or undefined when the property holds. */
export function stillPropertyProblem(fixtureId: string, property: StillProperty, measured: MeasuredStill): string | undefined {
  return holds(property, measured) ? undefined : `${fixtureId}: expected ${describeProperty(property)}, found ${found(property, measured)}`;
}
