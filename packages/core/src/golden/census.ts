// Face census, near-tie rule, pipeline minimums and top-label margins (009 FR-014 - FR-018,
// FR-024 - FR-026; data-model.md FaceCensus, PipelineMinimum; research R-5, A-11, A-12, A-17).
import type { Rect } from '../geometry/face-box-expander.ts';
import type { ModelName } from '../models/model-names.ts';
import { MODEL_NAMES } from '../models/model-names.ts';
import type { FaceCensusFields, Fixture, FixtureManifest, ReferenceFile, ReferenceOutput } from './schemas.ts';

export interface FaceCensus {
  readonly faceCount: number;
  /** The largest two areas, descending. */
  readonly faceAreas: readonly number[];
}

/** Integer pixel area of a face rectangle. */
export function faceArea(rect: Rect): number {
  return Math.max(0, Math.round(rect.right - rect.left)) * Math.max(0, Math.round(rect.bottom - rect.top));
}

/** The census of every face the detector found. */
export function faceCensus(rects: readonly Rect[]): FaceCensus {
  const areas = rects.map(faceArea).sort((a, b) => b - a);
  return { faceCount: rects.length, faceAreas: areas.slice(0, 2) };
}

/** The largest face (the first one when two are equally large), as 001's pipeline uses. */
export function largestFace(rects: readonly Rect[]): Rect | null {
  let best: Rect | null = null;
  let bestArea = -1;
  for (const rect of rects) {
    const area = faceArea(rect);
    if (area > bestArea) {
      best = rect;
      bestArea = area;
    }
  }
  return best;
}

/** The two largest faces are within 5% of each other (A-11): which one is "largest" is a coin toss. */
export function isNearTie(areas: readonly number[]): boolean {
  const [first, second] = areas;
  return areas.length === 2 && first !== undefined && second !== undefined && second >= 0.95 * first;
}

/** The largest face is at least 20% larger than the next (FR-016). */
export function isClearMultiFace(areas: readonly number[]): boolean {
  const [first, second] = areas;
  return areas.length === 2 && first !== undefined && second !== undefined && first >= 1.2 * second;
}

/** Why an output's census is missing or inconsistent, or undefined when it is complete. */
export function censusProblem(output: FaceCensusFields & { readonly faceFound: boolean }): string | undefined {
  if (output.faceCount === undefined || output.faceAreas === undefined) return 'no face census';
  if (output.faceFound !== output.faceCount > 0) return `faceFound ${String(output.faceFound)} but faceCount ${output.faceCount}`;
  if (output.faceAreas.length !== Math.min(output.faceCount, 2)) return `faceAreas has ${output.faceAreas.length} areas for faceCount ${output.faceCount}`;
  return undefined;
}

/**
 * Minimum non-excluded pipeline fixtures per model (A-12). A unit test pins this table: a value may
 * be raised, never lowered.
 */
export const MIN_PIPELINE_FIXTURES: Readonly<Record<ModelName, number>> = {
  AgeModel5: 3,
  AncestryModel9: 2,
  CharacterFlawsModel3: 1,
  CharacterModel4: 2,
  EmotionsModel1600: 3,
  EyeColorModel3: 3,
  EyebrowsModel: 3,
  FaceShapeModel1000d: 3,
  FeaturesFaceModel5: 3,
  GenderModel2: 3,
  HairColorModel8: 3,
  HairStyleModel4: 3,
  HeadwearModel3: 3,
  JawModel5: 3,
};

/** Pipeline fixtures that take part in pipeline golden (not excluded). */
export function activePipelineFixtures(manifest: FixtureManifest): Fixture[] {
  return manifest.fixtures.filter((f) => f.level === 'pipeline' && f.pipelineExcluded === undefined);
}

/** Non-excluded pipeline fixtures that list `model`. */
export function pipelineFixtureCount(manifest: FixtureManifest, model: ModelName): number {
  return activePipelineFixtures(manifest).filter((f) => f.models.includes(model)).length;
}

/** Top score minus runner-up score; 0 when the top is tied or there is no score (A-17). */
export function topLabelMargin(output: Pick<ReferenceOutput, 'scores'>): number {
  const scores = Object.values(output.scores).sort((a, b) => b - a);
  const [first, second] = scores;
  if (first === undefined) return 0;
  // Rounded like the recorded scores (6 decimals), so 0.51 - 0.49 is 0.02, not 0.020000000000000018.
  return Math.round((second === undefined ? first : first - second) * 1e6) / 1e6;
}

/** Above this margin a fixture's top label is stable enough for 003's end-to-end flows (FR-025). */
export const E2E_MARGIN = 0.02;

/**
 * A pipeline fixture is end-to-end suitable when it is not excluded and, in every reference set that
 * has it, every model it covers has a top-label margin above 0.02 (A-17).
 */
export function e2eSuitable(fixture: Fixture, referenceSets: readonly (readonly ReferenceFile[])[]): boolean {
  if (fixture.level !== 'pipeline' || fixture.pipelineExcluded !== undefined) return false;
  let seen = false;
  for (const set of referenceSets) {
    for (const model of fixture.models) {
      const output = set.find((r) => r.level === 'pipeline' && r.model === model)?.outputs.find((o) => o.fixtureId === fixture.id);
      if (!output) continue;
      seen = true;
      if (!output.faceFound || topLabelMargin(output) <= E2E_MARGIN) return false;
    }
  }
  return seen;
}

/** The fixture ids 003's flows may use for `model`. */
export function e2eFixtures(manifest: FixtureManifest, referenceSets: readonly (readonly ReferenceFile[])[], model: ModelName): string[] {
  return activePipelineFixtures(manifest)
    .filter((f) => f.models.includes(model) && e2eSuitable({ ...f, models: [model] }, referenceSets))
    .map((f) => f.id);
}

/** Every model, for callers that list e2e fixtures per model. */
export const CENSUS_MODELS: readonly ModelName[] = MODEL_NAMES;
