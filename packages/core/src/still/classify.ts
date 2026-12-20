// Classifying one still frame (contracts/still-core.md § still/classify.ts; data-model.md
// StillOutcome; FR-010 to FR-013, FR-025, FR-027; research §4). The same detection, face choice,
// crop, models and display rules as the live screen, with one sample and no averaging (native
// resets its tracker before every still run).
import type { ClassifierRunPorts } from '../classifiers/run.ts';
import { runClassifier } from '../classifiers/run.ts';
import type { ClassifierDefinition, Scores } from '../classifiers/definition.ts';
import { accessibleResult, classifierName } from '../classifiers/definition.ts';
import type { Frame } from '../frames/frame-source.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import { expandedBoundingBox } from '../geometry/face-box-expander.ts';
import type { AppLocale, Messages } from '../i18n/messages.ts';
import { AveragingWindow } from '../live/averaging.ts';
import type { Size } from '../live/mapping.ts';
import { selectFace } from '../live/select-face.ts';
import type { ModelName } from '../models/model-names.ts';

export interface StillPorts extends ClassifierRunPorts {
  /** Every face in the frame, frame pixel coordinates, detector order. May reject. */
  detectFaces(frame: Frame): Promise<Rect[]>;
}

export interface StillContext {
  readonly messages: Messages;
  readonly locale: AppLocale;
  readonly genderedLocale: boolean;
}

export type StillOutcome =
  | {
      readonly type: 'face';
      /** The crop rectangle in frame pixels (the drawn box). */
      readonly box: Rect;
      readonly frameSize: Size;
      readonly lines: readonly string[];
      /** "<classifier name>. <lines joined by '. '>" (002 FR-030). */
      readonly accessibleText: string;
    }
  | { readonly type: 'no-face'; readonly accessibleText: string }
  | { readonly type: 'failed' };

/** One frame through detection, face choice, crop, models and display. Never rejects. */
export async function classifyStill(frame: Frame, classifier: ClassifierDefinition, ports: StillPorts, ctx: StillContext): Promise<StillOutcome> {
  try {
    const faces = await ports.detectFaces(frame);
    const face = selectFace(faces, frame.width, frame.height);
    if (face === null) return { type: 'no-face', accessibleText: ctx.messages('still.noFace') };
    const box = expandedBoundingBox(face, frame.width, frame.height, classifier.primaryCropMode);
    const run = await runClassifier(frame, face, classifier, ports, { genderedLocale: ctx.genderedLocale });
    // A fresh window with one sample per model: the same float32 arithmetic as native's tracker after a reset.
    const window = new AveragingWindow();
    const averaged = new Map<ModelName, Scores>();
    for (const [model, scores] of run.scores) averaged.set(model, window.merge(model, scores, 0, 0));
    const lines = classifier.display(averaged, { messages: ctx.messages, locale: ctx.locale, form: run.form });
    const accessibleText = lines.length > 0 ? accessibleResult(classifierName(classifier, ctx.messages), lines, ctx.messages) : classifierName(classifier, ctx.messages);
    return { type: 'face', box, frameSize: { width: frame.width, height: frame.height }, lines, accessibleText };
  } catch {
    return { type: 'failed' };
  }
}
