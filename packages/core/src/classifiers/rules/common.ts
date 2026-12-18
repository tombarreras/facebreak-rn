// Shared pieces of the display rules (research §1, §2; data-model.md ScoreVector, DisplayContext,
// ResultLines). Every rule is a pure function of score vectors, the gender form and the strings.
//
// Float32 parity (FR-009, research §2): scores are float32 (Math.fround on entry); native Float
// arithmetic is emulated with Math.fround after every operation; a comparison against a Kotlin
// Double literal compares the float32 widened to double with the double literal (plain JS
// comparison), and one against a Float literal uses Math.fround(literal).
import type { AppLocale, MessageKey, Messages } from '../../i18n/messages.ts';
import { formatPercent } from '../../i18n/percent.ts';
import { MODEL_LABELS } from '../../models/labels.ts';
import type { ModelName } from '../../models/model-names.ts';
import { CLASSIFIER_TEXT } from './classifier-text.ts';

export type GenderForm = 'masculine' | 'feminine';

export interface DisplayContext {
  /** Localized strings incl. result.* keys (FR-011, FR-028). */
  readonly messages: Messages;
  /** Selects the percent pattern (FR-009). */
  readonly locale: AppLocale;
  /** masculine unless chosen per FR-026. */
  readonly form: GenderForm;
}

export interface ScoreEntry {
  readonly label: string;
  readonly score: number;
}

/** One entry per label, model label order, float32 scores (data-model.md ScoreVector). */
export type ScoreVector = readonly ScoreEntry[];

/** Ordered result lines; '' is a blank line (data-model.md ResultLines). */
export type ResultLines = string[];

/** Kotlin's sortByDescending: stable, ties keep their order; returns a new array. */
export function sortDescending<T extends ScoreEntry>(vector: readonly T[]): T[] {
  return [...vector].sort((a, b) => (a.score === b.score ? 0 : a.score > b.score ? -1 : b.score > a.score ? 1 : 0));
}

/**
 * The score vector of one model from a label → score map, in MODEL_LABELS order (not JS key order,
 * which puts numeric labels first), with float32 scores. Labels missing from the map are omitted.
 */
export function toScoreVector(model: ModelName, scores: Readonly<Record<string, number>> | undefined): ScoreVector {
  if (!scores) return [];
  const vector: ScoreEntry[] = [];
  for (const label of MODEL_LABELS[model]) {
    const score = scores[label];
    if (score !== undefined) vector.push({ label, score: Math.fround(score) });
  }
  return vector;
}

/** The float32 sum of the scores, accumulated as Kotlin's `var total = 0.0f; total += score`. */
export function floatSum(vector: readonly ScoreEntry[]): number {
  let total = Math.fround(0);
  for (const entry of vector) total = Math.fround(total + entry.score);
  return total;
}

/**
 * Each score divided by the float32 sum (Kotlin `score / total` on Floats). `zeroSum` instead of
 * NaN when the sum is zero (FR-023).
 */
export function rescale<T extends ScoreEntry>(vector: readonly T[]): { readonly vector: T[]; readonly zeroSum: boolean } {
  const total = floatSum(vector);
  if (total === 0 || !Number.isFinite(total)) return { vector: [], zeroSum: true };
  return { vector: vector.map((e) => ({ ...e, score: Math.fround(e.score / total) })), zeroSum: false };
}

/** Kotlin `floatScore >= 0.04` (Double literal): the float widened to double. */
export function geDouble(score: number, literal: number): boolean {
  return score >= literal;
}

/** Kotlin `floatScore > 0.5` (Double literal). */
export function gtDouble(score: number, literal: number): boolean {
  return score > literal;
}

/** Kotlin `floatScore > 0.33f` (Float literal). */
export function gtFloat(score: number, literal: number): boolean {
  return score > Math.fround(literal);
}

/** The message key of a native string resource name. */
export function resultKey(name: string): MessageKey {
  return `result.${name}` as MessageKey;
}

/**
 * The display text of a label, as the native ClassifierText.get (A.10): gendered labels take the
 * context's form; a label with no entry shows result.faceshape_unknown ("Unknown"). The table is
 * global in native (one `when` over every model's labels), so `model` only documents the caller.
 */
export function displayName(_model: ModelName | null, label: string, ctx: DisplayContext): string {
  const entry = CLASSIFIER_TEXT.get(label);
  if (!entry) return ctx.messages(resultKey('faceshape_unknown'));
  return ctx.messages(resultKey(entry.gendered ? `${entry.name}_${ctx.form}` : entry.name));
}

/** `formatPercent` in the context's locale. */
export function percent(value: number, ctx: DisplayContext): string {
  return formatPercent(value, ctx.locale);
}

/** The FR-023 line: the classifier's "nothing detected" line, or "Unknown". */
export function fallbackLine(classifierId: string, ctx: DisplayContext): string {
  switch (classifierId) {
    case 'eye-color':
      return ctx.messages(resultKey('eyecolor_closed_eyes'));
    case 'hair-color':
      return ctx.messages(resultKey('haircolor_no_hair_detected'));
    case 'physical-features':
      return ctx.messages(resultKey('physicalfeature_no_physical_features_detected'));
    default:
      return ctx.messages(resultKey('classification_unknown'));
  }
}

/** `[fallbackLine]` when `lines` is empty (FR-023), else `lines`. */
export function orFallback(lines: ResultLines, classifierId: string, ctx: DisplayContext): ResultLines {
  return lines.length > 0 ? lines : [fallbackLine(classifierId, ctx)];
}
