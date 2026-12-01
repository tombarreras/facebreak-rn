// Compares on-device golden results with the native references (research §5.5; data-model.md
// GoldenFinding).
import type { ModelName } from '../models/model-names.ts';
import { round6 } from './canonical-json.ts';
import type { GoldenLevel, GoldenPlatform, GoldenResult, ReferenceFile } from './schemas.ts';
import { topLabelsOf } from './schemas.ts';

/** FR-009: every score within ±0.02 absolute of the reference. */
export const SCORE_TOLERANCE = 0.02;

export type GoldenReason =
  | 'top-label-mismatch'
  | 'score-out-of-tolerance'
  | 'missing-result'
  | 'no-face'
  | 'stale-reference'
  | 'model-missing'
  | 'model-checksum-mismatch'
  | 'fixture-missing'
  | 'fixture-checksum-mismatch'
  | 'too-few-fixtures'
  | 'unknown-fixture'
  | 'run-error'
  // 009 preflight additions (contracts/golden-amendments.md)
  | 'too-few-pipeline-fixtures'
  | 'census-missing'
  | 'near-tie'
  | 'no-multi-face'
  | 'unapproved-fixture'
  | 'still-property';

export interface GoldenFinding {
  readonly fixtureId: string;
  readonly model: ModelName | '-';
  readonly level: GoldenLevel | '-';
  readonly platform: GoldenPlatform | '-';
  readonly status: 'pass' | 'fail';
  readonly reason?: GoldenReason;
  readonly maxAbsDiff: number | null;
  readonly worstLabel: string | null;
  readonly expectedTop: readonly string[];
  readonly actualTop: string | null;
  /** Diagnostic only (research A-5). */
  readonly inputHashMatch: boolean | null;
  /** One-line description, used in the report's FAIL lines. */
  readonly message: string;
}

const fmt = (n: number) => round6(n).toFixed(6);

function scoreDiff(expected: Readonly<Record<string, number>>, actual: Readonly<Record<string, number>>) {
  let maxAbsDiff = 0;
  let worstLabel: string | null = null;
  for (const [label, score] of Object.entries(expected)) {
    const got = actual[label];
    const diff = got === undefined ? Number.POSITIVE_INFINITY : Math.abs(got - score);
    if (worstLabel === null || diff > maxAbsDiff) {
      maxAbsDiff = diff;
      worstLabel = label;
    }
  }
  return { maxAbsDiff, worstLabel };
}

function actualTopOf(result: GoldenResult): string | null {
  return result.topLabels[0] ?? topLabelsOf(result.scores)[0] ?? null;
}

export function compare(reference: ReferenceFile, results: readonly GoldenResult[], platform: GoldenPlatform): GoldenFinding[] {
  const { model, level } = reference;
  return reference.outputs.map((expected): GoldenFinding => {
    const base = { fixtureId: expected.fixtureId, model, level, platform, expectedTop: [...expected.topLabels] };
    const result = results.find((r) => r.fixtureId === expected.fixtureId && r.model === model && r.level === level);
    if (!result) {
      return {
        ...base,
        status: 'fail',
        reason: 'missing-result',
        maxAbsDiff: null,
        worstLabel: null,
        actualTop: null,
        inputHashMatch: null,
        message: 'no result from the device for this fixture',
      };
    }
    const inputHashMatch =
      expected.inputSha256 !== null && result.inputSha256 !== null ? expected.inputSha256 === result.inputSha256 : null;
    const actualTop = actualTopOf(result);
    const common = { ...base, actualTop, inputHashMatch };

    if (result.modelSha256 !== reference.modelSha256) {
      return {
        ...common,
        status: 'fail',
        reason: 'stale-reference',
        maxAbsDiff: null,
        worstLabel: null,
        message: `bundled model ${result.modelSha256.slice(0, 12)} differs from the reference's ${reference.modelSha256.slice(0, 12)}; reference is stale, regenerate with npm run golden:record`,
      };
    }

    if (level === 'pipeline' && (!expected.faceFound || !result.faceFound)) {
      const who = !expected.faceFound && !result.faceFound ? 'neither the reference nor the device' : expected.faceFound ? 'the device' : 'the reference';
      return { ...common, status: 'fail', reason: 'no-face', maxAbsDiff: null, worstLabel: null, message: `no face found by ${who}` };
    }

    const { maxAbsDiff, worstLabel } = scoreDiff(expected.scores, result.scores);
    const topMatches = result.topLabels.length > 0 ? result.topLabels.some((l) => expected.topLabels.includes(l)) : actualTop !== null && expected.topLabels.includes(actualTop);
    const measured = { ...common, maxAbsDiff: Number.isFinite(maxAbsDiff) ? round6(maxAbsDiff) : maxAbsDiff, worstLabel };

    if (!topMatches) {
      return {
        ...measured,
        status: 'fail',
        reason: 'top-label-mismatch',
        message: `top label ${actualTop ?? '(none)'} vs expected ${expected.topLabels.join('|')}`,
      };
    }
    if (level === 'model' && round6(maxAbsDiff) > SCORE_TOLERANCE) {
      const label = worstLabel ?? '?';
      const got = result.scores[label];
      const want = expected.scores[label] ?? 0;
      return {
        ...measured,
        status: 'fail',
        reason: 'score-out-of-tolerance',
        message:
          got === undefined
            ? `${label} missing vs ${fmt(want)}`
            : `${label} ${fmt(got)} vs ${fmt(want)} (|diff| ${fmt(maxAbsDiff)} > ${SCORE_TOLERANCE})`,
      };
    }
    return { ...measured, status: 'pass', message: level === 'model' ? `max |diff| ${fmt(maxAbsDiff)}` : `top label ${actualTop ?? ''}` };
  });
}
