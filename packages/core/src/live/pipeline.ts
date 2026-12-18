// The live classification pipeline (contracts/live-pipeline.md; data-model.md LivePipeline).
// Platform-free: camera and fake frames both enter here, and the ports do the native work.
import { GENDER_FORM_MODEL } from '../classifiers/catalogue.ts';
import type { ClassifierDefinition, Scores } from '../classifiers/definition.ts';
import { classifierName } from '../classifiers/definition.ts';
import { genderFormOf } from '../classifiers/gender-form.ts';
import type { GenderForm } from '../classifiers/rules/common.ts';
import { toScoreVector } from '../classifiers/rules/common.ts';
import type { Frame } from '../frames/frame-source.ts';
import { cropFace } from '../geometry/bitmap-cropper.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import { expandedBoundingBox } from '../geometry/face-box-expander.ts';
import type { AppLocale, Messages } from '../i18n/messages.ts';
import { buildInputTensor } from '../models/input-tensor.ts';
import type { CropMode, ModelName } from '../models/model-names.ts';
import { AveragingWindow } from './averaging.ts';
import type { LiveMetricsSnapshot } from './metrics.ts';
import { LiveMetrics } from './metrics.ts';
import type { ResetReason } from './reset.ts';
import { selectFace } from './select-face.ts';
import type { LiveSettings } from './settings.ts';
import { analysisWindowMs } from './settings.ts';
import { DEFAULT_THROTTLE_TOLERANCE_MS, ScheduleThrottle } from './throttle.ts';

export interface LivePipelinePorts {
  /** Every face in the frame, frame pixel coordinates, detector order. May reject. */
  detectFaces(frame: Frame): Promise<Rect[]>;
  /** Scores per label (0..1), model label order. May reject. */
  classify(model: ModelName, tensor: Uint8Array): Promise<Scores>;
}

export interface LivePipelineOptions {
  readonly classifier: ClassifierDefinition;
  /** analysisTimeS is used here. */
  readonly settings: LiveSettings;
  /** Localized strings for the display rule. */
  readonly messages: Messages;
  /** The display locale: percent pattern (FR-009); default en. */
  readonly locale?: AppLocale;
  /**
   * The locale is gendered (FR-026, FR-037): gendered classifiers then choose the masculine or
   * feminine form from GenderModel2 on each classified frame. Default false.
   */
  readonly genderedLocale?: boolean;
  /** Default 100 (FR-016). */
  readonly throttleMs?: number;
  /** How early a classification may start against the schedule; default 40 (research A-40, A-51). */
  readonly throttleToleranceMs?: number;
  /**
   * Box-width filter applied after detection; default 0, because the detector already applies
   * FR-012's minimum face size (ML Kit minFaceSize 0.1), as native does (research A-1).
   */
  readonly minFaceRatio?: number;
  /** Clock for the first-result latency, on the same clock as frame timestamps; default Date.now (T104). */
  readonly now?: () => number;
}

export type FrameOutcome = 'dropped' | 'no-face' | 'tracked' | 'classified' | 'failed';

export interface LiveViewState {
  /** For coordinate mapping; null before the first processed frame. */
  readonly frameSize: { readonly width: number; readonly height: number } | null;
  /** The crop rectangle in frame coordinates; null when no face (FR-025). */
  readonly box: Rect | null;
  /** Display-rule output; empty when no face. */
  readonly lines: readonly string[];
  /** The last processed frame had no face. */
  readonly noFace: boolean;
  /** "<classifier name>. <lines>", "No face detected" or "" (FR-030). */
  readonly accessibleText: string;
  /** Classification has failed for a whole analysis window (A-3) or the model failed to load (A-24). */
  readonly analysisError: boolean;
  readonly metrics: LiveMetricsSnapshot;
}

export const DEFAULT_THROTTLE_MS = 100;

/** Keeps the `count` highest-scoring labels (FR-039), in their original order. */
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

interface ClassifyJob {
  readonly frame: Frame;
  readonly face: Rect;
  readonly classifier: ClassifierDefinition;
  readonly generation: number;
}

export class LivePipeline {
  private readonly ports: LivePipelinePorts;
  private classifier: ClassifierDefinition;
  private settings: LiveSettings;
  private readonly messages: Messages;
  private readonly locale: AppLocale;
  private readonly genderedLocale: boolean;
  private readonly throttle: ScheduleThrottle;
  private readonly minFaceRatio: number;
  private readonly window = new AveragingWindow();
  private readonly metrics = new LiveMetrics();
  private readonly listeners = new Set<(state: LiveViewState) => void>();
  /**
   * The two stages (FR-015 as amended 2026-12-17, research A-49): one frame in detection and one face
   * in classification at most. A frame that finds detection busy is dropped; a frame whose detection
   * finishes while classification is busy keeps its box, and if due is held in one slot (A-52).
   * Nothing is queued.
   */
  private detecting = false;
  private classifying = false;
  /**
   * The latest due face detected while classification was busy (A-52): one slot, replaced by each
   * newer one and taken as soon as classification is free, so a result does not wait for the next
   * detection. Never a queue: it holds at most one frame, at most one detection old.
   */
  private held: ClassifyJob | null = null;
  private readonly now: () => number;
  /** Incremented by every reset; a frame started before a reset never publishes after it. */
  private generation = 0;
  private firstFailureAtMs: number | null = null;
  private hadFace = false;
  private modelError = false;
  private current: LiveViewState;

  constructor(ports: LivePipelinePorts, options: LivePipelineOptions) {
    this.ports = ports;
    this.classifier = options.classifier;
    this.settings = options.settings;
    this.messages = options.messages;
    this.locale = options.locale ?? 'en';
    this.genderedLocale = options.genderedLocale ?? false;
    this.throttle = new ScheduleThrottle(options.throttleMs ?? DEFAULT_THROTTLE_MS, options.throttleToleranceMs ?? DEFAULT_THROTTLE_TOLERANCE_MS);
    this.minFaceRatio = options.minFaceRatio ?? 0;
    this.now = options.now ?? (() => Date.now());
    this.current = this.compose({ frameSize: null, box: null, lines: [], noFace: false, analysisError: false });
  }

  get state(): LiveViewState {
    return this.current;
  }

  get currentClassifier(): ClassifierDefinition {
    return this.classifier;
  }

  subscribe(listener: (state: LiveViewState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Never rejects. Resolves after the frame is fully handled, or immediately when dropped (FR-015). */
  async process(frame: Frame): Promise<FrameOutcome> {
    if (this.detecting) {
      this.metrics.frameDropped();
      this.publish({});
      return 'dropped';
    }
    this.detecting = true;
    const generation = this.generation;
    let detected: FrameOutcome | { readonly face: Rect; readonly classifier: ClassifierDefinition };
    try {
      detected = await this.detect(frame, generation);
    } catch {
      detected = generation === this.generation ? this.fail(frame) : 'dropped';
    } finally {
      this.detecting = false;
    }
    if (typeof detected === 'string') return detected;
    // A classification is due on a 100 ms schedule (FR-016, A-40) and runs only when the stage is free.
    if (!this.throttle.isDue(frame.timestampMs)) return 'tracked';
    const job: ClassifyJob = { frame, face: detected.face, classifier: detected.classifier, generation };
    if (this.classifying) {
      this.held = job;
      return 'tracked';
    }
    if (this.modelError) return 'failed';
    this.classifying = true;
    try {
      const outcome = await this.runClassification(job);
      // A face that became due while this one was classified goes next (A-52); its own process()
      // call already resolved as 'tracked'.
      for (let next = this.takeHeld(); next !== null; next = this.takeHeld()) await this.runClassification(next);
      return outcome;
    } finally {
      this.classifying = false;
    }
  }

  private takeHeld(): ClassifyJob | null {
    const job = this.held;
    this.held = null;
    if (job === null || job.generation !== this.generation || this.modelError || !this.throttle.isDue(job.frame.timestampMs)) return null;
    return job;
  }

  private async runClassification({ frame, face, classifier, generation }: ClassifyJob): Promise<FrameOutcome> {
    try {
      return await this.classifyFace(frame, face, classifier, generation);
    } catch {
      // Defensive: a bug in a display rule must not break the frame loop.
      return generation === this.generation ? this.fail(frame) : 'dropped';
    }
  }

  /** Clears the window, the lines, the throttle and the failure tracker (FR-018, SC-005). */
  reset(reason: ResetReason): void {
    this.generation += 1;
    this.held = null;
    this.window.clear();
    this.throttle.clear();
    this.firstFailureAtMs = null;
    this.hadFace = false;
    if (reason === 'camera-restarted') this.metrics.reset();
    // A model-load failure belongs to the classifier that failed (T100): a retry or a switch clears
    // it, and the session sets it again if the new classifier's models fail to load too.
    if (reason === 'retry' || reason === 'classifier-changed') this.modelError = false;
    this.publish({ box: null, lines: [], noFace: reason === 'no-face', analysisError: this.modelError });
  }

  /** Switches the classifier; a different one resets the result (US3 AC2). */
  setClassifier(classifier: ClassifierDefinition): void {
    const changed = classifier.id !== this.classifier.id;
    this.classifier = classifier;
    if (changed) this.reset('classifier-changed');
  }

  /** New settings; a change of the analysis time resets the result. */
  setSettings(settings: LiveSettings): void {
    const changed = settings.analysisTimeS !== this.settings.analysisTimeS;
    this.settings = settings;
    if (changed) this.reset('analysis-time-changed');
  }

  /** The model could not be loaded (A-24): show "Analysis unavailable" at once. */
  setModelError(failed: boolean): void {
    this.modelError = failed;
    this.publish({ analysisError: failed || this.current.analysisError });
  }

  /** Detection stage: finds the face and publishes its box, or the no-face state. */
  private async detect(frame: Frame, generation: number): Promise<FrameOutcome | { readonly face: Rect; readonly classifier: ClassifierDefinition }> {
    const frameSize = { width: frame.width, height: frame.height };
    let faces: Rect[];
    try {
      faces = await this.ports.detectFaces(frame);
    } catch {
      if (generation !== this.generation) return 'dropped';
      return this.fail(frame);
    }
    if (generation !== this.generation) return 'dropped';
    this.metrics.frameProcessed(frame.timestampMs);

    const face = selectFace(faces, frame.width, frame.height, this.minFaceRatio);
    if (face === null) {
      this.reset('no-face');
      this.publish({ frameSize });
      return 'no-face';
    }

    const classifier = this.classifier;
    const box = expandedBoundingBox(face, frame.width, frame.height, classifier.primaryCropMode);
    this.hadFace = true;
    this.metrics.boxUpdated(frame.timestampMs);
    this.publish({ frameSize, box, noFace: false });
    return { face, classifier };
  }

  /** Classification stage: runs every model on the face's crops and publishes the averaged lines. */
  private async classifyFace(frame: Frame, face: Rect, classifier: ClassifierDefinition, generation: number): Promise<FrameOutcome> {
    const averaged = new Map<ModelName, Scores>();
    const windowMs = analysisWindowMs(this.settings);
    const merged: { model: ModelName; scores: Scores }[] = [];
    // Every model of a classifier runs on the one crop that is also the drawn box (FR-006, FR-007).
    const cropMode: CropMode = classifier.primaryCropMode;
    let tensor: Uint8Array | null = null;
    const input = (): Uint8Array => (tensor ??= buildInputTensor(cropFace(frame, face, cropMode)));
    const raw = new Map<ModelName, Scores>();
    for (const { model } of classifier.models) {
      let scores: Scores;
      try {
        scores = await this.ports.classify(model, input());
      } catch {
        if (generation !== this.generation) return 'dropped';
        return this.fail(frame);
      }
      if (generation !== this.generation) return 'dropped';
      raw.set(model, scores);
      merged.push({ model, scores: classifier.topLabels !== undefined ? keepTopLabels(scores, classifier.topLabels) : scores });
    }
    // The wording form (FR-026): GenderModel2's unaveraged output on this frame's crop. Gender reuses
    // its own output (A-2); a failed form run fails the frame like any classification (A-9).
    let form: GenderForm = 'masculine';
    if (classifier.gendered && this.genderedLocale) {
      let genderScores = raw.get(GENDER_FORM_MODEL);
      if (genderScores === undefined) {
        try {
          genderScores = await this.ports.classify(GENDER_FORM_MODEL, input());
        } catch {
          if (generation !== this.generation) return 'dropped';
          return this.fail(frame);
        }
        if (generation !== this.generation) return 'dropped';
      }
      form = genderFormOf(toScoreVector(GENDER_FORM_MODEL, genderScores));
    }
    // Merge only after every model succeeded, so a failed frame adds no partial sample.
    for (const { model, scores } of merged) averaged.set(model, this.window.merge(model, scores, frame.timestampMs, windowMs));

    const lines = classifier.display(averaged, { messages: this.messages, locale: this.locale, form });
    this.throttle.record(frame.timestampMs);
    this.firstFailureAtMs = null;
    this.metrics.resultPublished(frame.timestampMs, this.now());
    this.publish({ lines, analysisError: false });
    return 'classified';
  }

  /**
   * A failed frame is dropped and the last lines stay; a long run of failures sets analysisError
   * (A-3), which replaces the lines with the error until the next successful classification.
   */
  private fail(frame: Frame): FrameOutcome {
    if (this.hadFace) {
      if (this.firstFailureAtMs === null) this.firstFailureAtMs = frame.timestampMs;
      if (frame.timestampMs - this.firstFailureAtMs >= analysisWindowMs(this.settings)) {
        this.publish({ analysisError: true });
        return 'failed';
      }
    }
    this.publish({});
    return 'failed';
  }

  private publish(patch: Partial<Omit<LiveViewState, 'accessibleText' | 'metrics'>>): void {
    const analysisError = (patch.analysisError ?? this.current.analysisError) || this.modelError;
    const next = this.compose({
      frameSize: patch.frameSize !== undefined ? patch.frameSize : this.current.frameSize,
      box: patch.box !== undefined ? patch.box : this.current.box,
      // "Analysis unavailable" replaces the result (spec Edge Cases "Inference fails"); the box keeps tracking.
      lines: analysisError ? [] : (patch.lines ?? this.current.lines),
      noFace: patch.noFace ?? this.current.noFace,
      analysisError,
    });
    this.current = next;
    for (const listener of [...this.listeners]) listener(next);
  }

  private compose(base: Omit<LiveViewState, 'accessibleText' | 'metrics'>): LiveViewState {
    let accessibleText = '';
    if (base.lines.length > 0) accessibleText = `${classifierName(this.classifier, this.messages)}. ${base.lines.join('. ')}`;
    else if (base.noFace) accessibleText = this.messages('live.noFace');
    return { ...base, accessibleText, metrics: this.metrics.snapshot() };
  }
}
