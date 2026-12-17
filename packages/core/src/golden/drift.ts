// Reference drift (010 research R-2, data-model.md "Reference drift entry"): lists every value that moves
// between two versions of a reference file, so a recording commit can call out each one (Principle IV).
// Pure: no Node, React Native or Expo import.
import { round6 } from './canonical-json.ts';
import { SCORE_TOLERANCE } from './comparator.ts';
import type { ReferenceFile, ReferenceOutput } from './schemas.ts';

export type DriftKind = 'score' | 'top-label' | 'face-found' | 'input-hash' | 'added' | 'removed' | 'census';

export interface ReferenceDriftEntry {
  readonly file: string;
  readonly fixtureId: string;
  readonly model: string;
  readonly kind: DriftKind;
  /** `score`: the label; `census`: `faceCount` or `faceAreas`. */
  readonly label?: string;
  readonly before: number | string | boolean | null;
  readonly after: number | string | boolean | null;
  /** `score` only: after - before, rounded to 6 decimals; listed only when |delta| > tolerance. */
  readonly delta?: number;
}

/** The default drift tolerance: the golden score tolerance (FR-009). */
export const DRIFT_TOLERANCE = SCORE_TOLERANCE;

const labelsText = (labels: readonly string[]) => [...labels].sort().join(', ');
const areasText = (areas: readonly number[] | undefined) => `[${(areas ?? []).join(', ')}]`;
const hasCensus = (o: ReferenceOutput) => o.faceCount !== undefined;

function outputDrift(file: string, model: string, before: ReferenceOutput, after: ReferenceOutput, tolerance: number): ReferenceDriftEntry[] {
  const fixtureId = after.fixtureId;
  const base = { file, fixtureId, model };
  const entries: ReferenceDriftEntry[] = [];
  if (before.inputSha256 !== after.inputSha256) entries.push({ ...base, kind: 'input-hash', before: before.inputSha256, after: after.inputSha256 });
  if (before.faceFound !== after.faceFound) entries.push({ ...base, kind: 'face-found', before: before.faceFound, after: after.faceFound });
  if (labelsText(before.topLabels) !== labelsText(after.topLabels)) {
    entries.push({ ...base, kind: 'top-label', before: labelsText(before.topLabels), after: labelsText(after.topLabels) });
  }
  const labels = [...new Set([...Object.keys(before.scores), ...Object.keys(after.scores)])].sort();
  for (const label of labels) {
    const b = before.scores[label];
    const a = after.scores[label];
    if (b === undefined || a === undefined) {
      // A score that appears or disappears (a face-found flip) is a move by its whole value.
      const value = a ?? b ?? 0;
      if (round6(Math.abs(value)) > tolerance) entries.push({ ...base, kind: 'score', label, before: b ?? null, after: a ?? null, delta: round6((a ?? 0) - (b ?? 0)) });
      continue;
    }
    const delta = round6(a - b);
    if (Math.abs(delta) > tolerance) entries.push({ ...base, kind: 'score', label, before: b, after: a, delta });
  }
  // Census fields appearing for the first time are not drift; a census that changes is.
  if (hasCensus(before) && hasCensus(after)) {
    if (before.faceCount !== after.faceCount) entries.push({ ...base, kind: 'census', label: 'faceCount', before: before.faceCount ?? null, after: after.faceCount ?? null });
    if (areasText(before.faceAreas) !== areasText(after.faceAreas)) {
      entries.push({ ...base, kind: 'census', label: 'faceAreas', before: areasText(before.faceAreas), after: areasText(after.faceAreas) });
    }
  }
  return entries;
}

/**
 * Every difference between two versions of one reference file. `before` is null for a new file and
 * `after` is null for a removed one. Scores are listed only when they move by more than `tolerance`.
 */
export function referenceDrift(
  before: ReferenceFile | null,
  after: ReferenceFile | null,
  tolerance: number = DRIFT_TOLERANCE,
  file = '',
): ReferenceDriftEntry[] {
  const model = after?.model ?? before?.model ?? '';
  const beforeById = new Map((before?.outputs ?? []).map((o) => [o.fixtureId, o]));
  const afterById = new Map((after?.outputs ?? []).map((o) => [o.fixtureId, o]));
  const ids = [...new Set([...beforeById.keys(), ...afterById.keys()])].sort();
  const entries: ReferenceDriftEntry[] = [];
  for (const fixtureId of ids) {
    const b = beforeById.get(fixtureId);
    const a = afterById.get(fixtureId);
    if (!b && a) entries.push({ file, fixtureId, model, kind: 'added', before: null, after: labelsText(a.topLabels) || (a.faceFound ? '' : 'no face') });
    else if (b && !a) entries.push({ file, fixtureId, model, kind: 'removed', before: labelsText(b.topLabels) || (b.faceFound ? '' : 'no face'), after: null });
    else if (b && a) entries.push(...outputDrift(file, model, b, a, tolerance));
  }
  return entries;
}

/** The summary line of a drift report (contracts/recording-round.md "golden:drift"). */
export function driftSummary(entries: readonly ReferenceDriftEntry[], tolerance: number = DRIFT_TOLERANCE): string {
  if (entries.length === 0) return `no value moved by more than ${tolerance}`;
  const files = new Set(entries.map((e) => e.file)).size;
  return `${entries.length} value${entries.length === 1 ? '' : 's'} moved by more than ${tolerance} in ${files} file${files === 1 ? '' : 's'}`;
}

function show(v: ReferenceDriftEntry['before']): string {
  return v === null ? '-' : typeof v === 'string' ? (v === '' ? '""' : v) : String(v);
}

/** One Markdown bullet for an entry. */
export function driftLine(e: ReferenceDriftEntry): string {
  const what = e.label ? `${e.kind} ${e.label}` : e.kind;
  const delta = e.delta !== undefined ? ` (${e.delta > 0 ? '+' : ''}${e.delta})` : '';
  return `- ${e.fixtureId}: ${what} ${show(e.before)} -> ${show(e.after)}${delta}`;
}
