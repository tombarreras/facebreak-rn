// Test helpers for the display-rule tests (not exported from the core).
import { messagesFor } from '../../i18n/locales.ts';
import type { AppLocale } from '../../i18n/messages.ts';
import { MODEL_LABELS } from '../../models/labels.ts';
import type { ModelName } from '../../models/model-names.ts';
import type { DisplayContext, GenderForm, ScoreVector } from './common.ts';

/** A display context with the imported strings of `locale`. */
export function ctx(locale: AppLocale = 'en', form: GenderForm = 'masculine'): DisplayContext {
  return { messages: messagesFor(locale), locale, form };
}

/** Every label of `model` in label order: the given scores (float32), 0 elsewhere. */
export function vec(model: ModelName, given: Readonly<Record<string, number>>): ScoreVector {
  for (const label of Object.keys(given)) if (!MODEL_LABELS[model].includes(label)) throw new Error(`${model} has no label ${label}`);
  return MODEL_LABELS[model].map((label) => ({ label, score: Math.fround(given[label] ?? 0) }));
}

/** The float32 just above / below a float32 value. */
export function nextUp(x: number): number {
  const f = new Float32Array([Math.fround(x)]);
  const i = new Int32Array(f.buffer);
  i[0] = (i[0] ?? 0) + (x >= 0 ? 1 : -1);
  return f[0] ?? 0;
}

export function nextDown(x: number): number {
  const f = new Float32Array([Math.fround(x)]);
  const i = new Int32Array(f.buffer);
  i[0] = (i[0] ?? 0) - (x > 0 ? 1 : -1);
  return f[0] ?? 0;
}

/** The smallest float32 that is >= the double `x`, and the largest float32 < `x`. */
export function float32AtOrAbove(x: number): number {
  const f = Math.fround(x);
  return f >= x ? f : nextUp(f);
}

export function float32Below(x: number): number {
  const f = Math.fround(x);
  return f < x ? f : nextDown(f);
}

export const NBSP = ' ';
