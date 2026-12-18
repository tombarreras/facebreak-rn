// The model stage shared by the live pipeline and the still screen (004 contracts/still-core.md §
// classifiers/run.ts; research §4). Moved out of LivePipeline.classifyFace with no behaviour change:
// one input tensor from the classifier's primary crop, every model in order, the top labels kept
// when the classifier asks, and GenderModel2's form for gendered wording.
import type { Frame } from '../frames/frame-source.ts';
import { cropFace } from '../geometry/bitmap-cropper.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import { buildInputTensor } from '../models/input-tensor.ts';
import type { ModelName } from '../models/model-names.ts';
import { GENDER_FORM_MODEL } from './catalogue.ts';
import type { ClassifierDefinition, Scores } from './definition.ts';
import { genderFormOf } from './gender-form.ts';
import type { GenderForm } from './rules/common.ts';
import { toScoreVector } from './rules/common.ts';

export interface ClassifierRunPorts {
  /** Scores per label (0..1), model label order. May reject. */
  classify(model: ModelName, tensor: Uint8Array): Promise<Scores>;
}

export interface ClassifierRun {
  /** Each model's scores, after `topLabels`, in the classifier's model order. */
  readonly scores: ReadonlyMap<ModelName, Scores>;
  readonly form: GenderForm;
}

export interface ClassifierRunOptions {
  /** The locale is gendered (003 FR-026): gendered classifiers need GenderModel2's form. */
  readonly genderedLocale: boolean;
  /**
   * Checked after every model run; true stops the run with a ClassifierRunCancelled rejection, so a
   * live frame from before a reset runs no further model (LivePipeline's generation check).
   */
  readonly cancelled?: () => boolean;
}

/** The run was stopped by `cancelled`. */
export class ClassifierRunCancelled extends Error {
  constructor() {
    super('classification cancelled');
    this.name = 'ClassifierRunCancelled';
  }
}

/** Keeps the `count` highest-scoring labels (002 FR-039), in their original order. */
export function keepTopLabels(scores: Scores, count: number): Record<string, number> {
  const keep = new Set(
    Object.entries(scores)
      .map(([label, score], index) => ({ label, score, index }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, Math.max(0, count))
      .map((e) => e.label),
  );
  const out: Record<string, number> = {};
  for (const [label, score] of Object.entries(scores)) if (keep.has(label)) out[label] = score;
  return out;
}

/** Runs a classifier's models on one face. Rejects when any model run rejects. */
export async function runClassifier(
  frame: Frame,
  face: Rect,
  classifier: ClassifierDefinition,
  ports: ClassifierRunPorts,
  options: ClassifierRunOptions,
): Promise<ClassifierRun> {
  const check = (): void => {
    if (options.cancelled?.() === true) throw new ClassifierRunCancelled();
  };
  // Every model of a classifier runs on the one crop that is also the drawn box (002 FR-006, FR-007).
  let tensor: Uint8Array | null = null;
  const input = (): Uint8Array => (tensor ??= buildInputTensor(cropFace(frame, face, classifier.primaryCropMode)));
  const raw = new Map<ModelName, Scores>();
  const scores = new Map<ModelName, Scores>();
  for (const { model } of classifier.models) {
    const result = await ports.classify(model, input());
    check();
    raw.set(model, result);
    scores.set(model, classifier.topLabels !== undefined ? keepTopLabels(result, classifier.topLabels) : result);
  }
  // The wording form (003 FR-026): GenderModel2's unaveraged output on this crop. Gender reuses its
  // own output (A-2); a failed form run fails the whole run (A-9).
  let form: GenderForm = 'masculine';
  if (classifier.gendered && options.genderedLocale) {
    let genderScores = raw.get(GENDER_FORM_MODEL);
    if (genderScores === undefined) {
      genderScores = await ports.classify(GENDER_FORM_MODEL, input());
      check();
    }
    form = genderFormOf(toScoreVector(GENDER_FORM_MODEL, genderScores));
  }
  return { scores, form };
}
