// `npm run golden:e2e-fixtures` (009 FR-025, A-17): prints, per model, the pipeline fixtures whose top
// label is stable enough for end-to-end flows: not excluded, and a top-label margin above 0.02 in
// every committed reference set. Margins are derived from the recorded scores, never stored.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { FixtureManifest, ReferenceFile, Size, Viewport } from '@facebreak/core';
import { activePipelineFixtures, displayedRect, E2E_MARGIN, e2eFixtures, fitScale, MODEL_NAMES, PRESET_REFERENCE_VIEW } from '@facebreak/core';

import { readGoldenFiles } from '../verify/checks/golden-inputs.ts';

/** One line per model: `<Model>: <fixture ids>` or `<Model>: none`. */
export function e2eFixtureLines(manifest: FixtureManifest, referenceSets: readonly (readonly ReferenceFile[])[]): string[] {
  return MODEL_NAMES.map((model) => {
    const ids = e2eFixtures(manifest, referenceSets, model);
    return `${model}: ${ids.length > 0 ? ids.join(', ') : 'none'}`;
  });
}

export { PRESET_REFERENCE_VIEW };

/** The still fixture whose second face `still-zoom.yaml` zooms onto (004 US3). */
export const TWO_FACES_FIXTURE = 'still/two-faces';

/**
 * The centre of the second (smaller) face of `still/two-faces`, in its image pixels. The census
 * records face areas, not positions, so the centre was measured once on the 1280 x 720 image (the
 * bottom-right panel of the collage; research A-28).
 */
export const TWO_FACES_SECOND_FACE_CENTRE = { x: 1035, y: 505 } as const;

/** The preset makes the second face this fraction of the reference view's width, so the first face (left of x 760) is
 * outside the view. */
export const SECOND_FACE_VIEW_FRACTION = 0.7;

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;

/**
 * The viewport preset onto the second face of `still/two-faces`: the zoom from the census's second
 * face area (scaled from the pipeline fixture it shares its file with), the pan that puts the measured
 * centre at the reference view's centre.
 */
export function secondFacePreset(manifest: FixtureManifest, referenceSets: readonly (readonly ReferenceFile[])[]): Viewport {
  const still = manifest.fixtures.find((f) => f.id === TWO_FACES_FIXTURE);
  if (!still?.sharesFileWith) throw new Error(`${TWO_FACES_FIXTURE} is not in the manifest or shares no pipeline fixture's file`);
  const pipeline = manifest.fixtures.find((f) => f.id === still.sharesFileWith);
  if (!pipeline) throw new Error(`${still.sharesFileWith} is not in the manifest`);
  const areas = referenceSets.map((set) => {
    const output = set.flatMap((r) => (r.level === 'pipeline' ? r.outputs : [])).find((o) => o.fixtureId === pipeline.id && o.faceAreas !== undefined);
    const second = output?.faceAreas?.[1];
    if (second === undefined) throw new Error(`the census of ${pipeline.id} has no second face in every reference set`);
    return second;
  });
  const pixelScale = still.width / pipeline.width;
  const side = Math.sqrt(Math.min(...areas)) * pixelScale;
  const image: Size = { width: still.width, height: still.height };
  const zoom = round2((SECOND_FACE_VIEW_FRACTION * PRESET_REFERENCE_VIEW.width) / (side * fitScale(image, PRESET_REFERENCE_VIEW)));
  const scale = fitScale(image, PRESET_REFERENCE_VIEW) * zoom;
  const c = TWO_FACES_SECOND_FACE_CENTRE;
  return { zoom, panX: round2(-(c.x - still.width / 2) * scale), panY: round2(-(c.y - still.height / 2) * scale) };
}

/** The model whose fixtures make share-live.yaml's sequence (005 T058): Age, the default classifier. */
export const SHARE_LIVE_MODEL = 'AgeModel5' as const;

/** The top label of a fixture's output for a model in a reference set, or undefined when it is not recorded. */
function topLabel(set: readonly ReferenceFile[], model: string, fixtureId: string): string | undefined {
  const output = set.find((r) => r.level === 'pipeline' && r.model === model)?.outputs.find((o) => o.fixtureId === fixtureId);
  if (!output?.faceFound) return undefined;
  let best: string | undefined;
  let bestScore = -Infinity;
  for (const [label, score] of Object.entries(output.scores)) {
    if (score > bestScore) {
      best = label;
      bestScore = score;
    }
  }
  return best;
}

/**
 * share-live.yaml's fixture sequence (005 contracts/test-launch.md § share-live.yaml, tasks T058): two
 * active Age pipeline fixtures with a face in every reference set and different top labels in every
 * set, so the result changes between consecutive frames of the looped two-frame sequence. The flow
 * asserts no result text, so the 0.02 margin of 003's flows is not needed; e2e-suitable fixtures come
 * first, then the rest, each in manifest order. Deterministic: the same census gives the same pair.
 */
export function shareLiveFixtures(manifest: FixtureManifest, referenceSets: readonly (readonly ReferenceFile[])[]): readonly [string, string] {
  const suitable = e2eFixtures(manifest, referenceSets, SHARE_LIVE_MODEL);
  const withFace = activePipelineFixtures(manifest)
    .filter((f) => f.models.includes(SHARE_LIVE_MODEL))
    .map((f) => f.id)
    .filter((id) => referenceSets.every((set) => !set.some((r) => r.level === 'pipeline' && r.model === SHARE_LIVE_MODEL) || topLabel(set, SHARE_LIVE_MODEL, id) !== undefined));
  const ids = [...suitable, ...withFace.filter((id) => !suitable.includes(id))];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = ids[i];
      const b = ids[j];
      if (a === undefined || b === undefined) continue;
      const differ = referenceSets.every((set) => {
        const la = topLabel(set, SHARE_LIVE_MODEL, a);
        const lb = topLabel(set, SHARE_LIVE_MODEL, b);
        return la === undefined || lb === undefined || la !== lb;
      });
      const recorded = referenceSets.some((set) => topLabel(set, SHARE_LIVE_MODEL, a) !== undefined && topLabel(set, SHARE_LIVE_MODEL, b) !== undefined);
      if (differ && recorded) return [a, b];
    }
  }
  throw new Error(`no two e2e-suitable ${SHARE_LIVE_MODEL} fixtures have different top labels`);
}

/** `zoom,panX,panY` as `stillViewports` takes it. */
export const presetText = (vp: Viewport): string => `${vp.zoom},${vp.panX},${vp.panY}`;

/** Where an image point lands in the view for a viewport (pt); used by the preset's test. */
export function viewPointOf(image: Size, view: Size, vp: Viewport, point: { readonly x: number; readonly y: number }): { x: number; y: number } {
  const rect = displayedRect(image, view, vp);
  const scale = (rect.right - rect.left) / image.width;
  return { x: rect.left + point.x * scale, y: rect.top + point.y * scale };
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const inputs = readGoldenFiles(repoRoot);
  const sets = Object.values(inputs.referenceSets).filter((s): s is ReferenceFile[] => s !== undefined);
  console.log(`golden:e2e-fixtures: pipeline fixtures with a top-label margin above ${E2E_MARGIN} in every reference set (${Object.keys(inputs.referenceSets).join(', ')})`);
  for (const line of e2eFixtureLines(inputs.manifest, sets)) console.log(line);
  console.log(`share-live fixture (${SHARE_LIVE_MODEL}, result changes every frame): ${shareLiveFixtures(inputs.manifest, sets).join(',')}`);
  console.log(`${TWO_FACES_FIXTURE} second-face preset (${PRESET_REFERENCE_VIEW.width}x${PRESET_REFERENCE_VIEW.height} pt): ${presetText(secondFacePreset(inputs.manifest, sets))}`);
}
