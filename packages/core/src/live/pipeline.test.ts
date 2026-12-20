import { describe, expect, it, jest } from '@jest/globals';

import { AGE } from '../classifiers/age.ts';
import type { ClassifierDefinition, Scores } from '../classifiers/definition.ts';
import type { Frame } from '../frames/frame-source.ts';
import { cropFace } from '../geometry/bitmap-cropper.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import { expandedBoundingBox } from '../geometry/face-box-expander.ts';
import { DEFAULT_CAMERA_FPS } from '../frames/config.ts';
import { EN } from '../i18n/en.ts';
import type { AppLocale } from '../i18n/messages.ts';
import { messagesFor } from '../i18n/locales.ts';
import type { DisplayContext } from '../classifiers/rules/common.ts';
import { AGE_MODEL5_LABELS } from '../models/labels.ts';
import { buildInputTensor } from '../models/input-tensor.ts';
import type { ModelName } from '../models/model-names.ts';
import type { LivePipelinePorts, LiveViewState } from './pipeline.ts';
import { keepTopLabels, LivePipeline } from './pipeline.ts';
import { RESET_REASONS } from './reset.ts';
import { DEFAULT_LIVE_SETTINGS } from './settings.ts';

const W = 100;
const H = 80;
const FACE: Rect = { left: 40, top: 20, right: 60, bottom: 45 };

function frame(timestampMs: number, seed = 0): Frame {
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < data.length; i++) data[i] = (i * 7 + seed) & 0xff;
  return { width: W, height: H, data, sequence: 0, timestampMs, sourceId: 'test' };
}

/** A classifier whose lines show the averaged score of each label: "a=0.5". */
const ECHO: ClassifierDefinition = {
  id: 'echo',
  nameKey: 'classifier.age',
  fixedName: 'Echo',
  models: [{ model: 'AgeModel5', cropMode: 'shoulders' }],
  primaryCropMode: 'shoulders',
  tier: 'free',
  gendered: false,
  display: (averaged) => Object.entries(averaged.get('AgeModel5') ?? {}).map(([label, score]) => `${label}=${score}`),
};

interface Harness {
  pipeline: LivePipeline;
  detect: jest.Mock<(frame: Frame) => Promise<Rect[]>>;
  classify: jest.Mock<(model: ModelName, tensor: Uint8Array) => Promise<Scores>>;
  states: LiveViewState[];
}

function harness(
  options: { classifier?: ClassifierDefinition; faces?: Rect[]; scores?: Scores; analysisTimeS?: number; now?: () => number; locale?: AppLocale; genderedLocale?: boolean } = {},
): Harness {
  const detect = jest.fn<(frame: Frame) => Promise<Rect[]>>(() => Promise.resolve(options.faces ?? [FACE]));
  const classify = jest.fn<(model: ModelName, tensor: Uint8Array) => Promise<Scores>>(() => Promise.resolve(options.scores ?? { a: 1 }));
  const ports: LivePipelinePorts = { detectFaces: detect, classify };
  const pipeline = new LivePipeline(ports, {
    classifier: options.classifier ?? ECHO,
    settings: { ...DEFAULT_LIVE_SETTINGS, analysisTimeS: options.analysisTimeS ?? 5 },
    messages: EN,
    ...(options.locale ? { locale: options.locale } : {}),
    ...(options.genderedLocale !== undefined ? { genderedLocale: options.genderedLocale } : {}),
    ...(options.now ? { now: options.now } : {}),
  });
  const states: LiveViewState[] = [];
  pipeline.subscribe((s) => states.push(s));
  return { pipeline, detect, classify, states };
}

describe('LivePipeline per-frame outcomes (contracts/live-pipeline.md)', () => {
  it('no-face: clears box and lines and says "No face detected"', async () => {
    const h = harness({ faces: [] });
    await expect(h.pipeline.process(frame(0))).resolves.toBe('no-face');
    expect(h.pipeline.state).toMatchObject({ box: null, lines: [], noFace: true, accessibleText: 'No face detected', frameSize: { width: W, height: H } });
    expect(h.classify).not.toHaveBeenCalled();
  });

  it('classified: the box is the shoulders crop and the tensor is built from the same crop (FR-014)', async () => {
    const h = harness();
    await expect(h.pipeline.process(frame(0))).resolves.toBe('classified');
    expect(h.pipeline.state.box).toEqual(expandedBoundingBox(FACE, W, H, 'shoulders'));
    expect(h.classify).toHaveBeenCalledTimes(1);
    expect(h.classify.mock.calls[0]?.[0]).toBe('AgeModel5');
    expect(h.classify.mock.calls[0]?.[1]).toEqual(buildInputTensor(cropFace(frame(0), FACE, 'shoulders')));
    expect(h.pipeline.state.lines).toEqual(['a=1']);
    expect(h.pipeline.state.noFace).toBe(false);
  });

  // FR-016 on a 100 ms schedule with 40 ms of tolerance (research A-40, A-51): a run is due 60 ms
  // after the first, then every 100 ms of schedule; earlier frames are only tracked.
  it('tracked: classify on a 100 ms schedule, box updated on every face frame (FR-016, A-40)', async () => {
    const h = harness();
    const outcomes = [];
    for (const t of [0, 50, 59, 60, 140, 159, 160]) outcomes.push(await h.pipeline.process(frame(t)));
    expect(outcomes).toEqual(['classified', 'tracked', 'tracked', 'classified', 'tracked', 'tracked', 'classified']);
    expect(h.classify).toHaveBeenCalledTimes(3);
    expect(h.pipeline.state.metrics.processedFrames).toBe(7);
    expect(h.states.filter((s) => s.box !== null).length).toBeGreaterThanOrEqual(7);
  });

  // SC-002: at least 8 results a second from camera frames at the default rate, with the jitter of
  // millisecond clocks and late delivery; never more than native's 10 a second (FR-016).
  it.each([
    ['evenly spaced', () => 0],
    ['jittered by up to ±7 ms', (i: number) => [0, 7, -6, 3, -7, 5, -2, 6, -5, 1][i % 10] ?? 0],
  ])('classifies 8 to 10 times a second from %s frames at DEFAULT_CAMERA_FPS (SC-002, A-41)', async (_name, jitter) => {
    const h = harness();
    const classifiedAt: number[] = [];
    const seconds = 5;
    for (let i = 0; i < DEFAULT_CAMERA_FPS * seconds; i++) {
      const t = Math.round((i * 1000) / DEFAULT_CAMERA_FPS) + jitter(i);
      if ((await h.pipeline.process(frame(t))) === 'classified') classifiedAt.push(t);
    }
    expect(classifiedAt.length).toBeGreaterThanOrEqual(8 * seconds);
    // The n-th run is at least (n - 1) * 100 - 40 ms after the first, so a window can hold one more.
    expect(classifiedAt.length).toBeLessThanOrEqual(10 * seconds + 1);
    const gaps = classifiedAt.slice(1).map((t, i) => t - (classifiedAt[i] ?? 0));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(60);
    expect(Math.max(...gaps)).toBeLessThan(125);
  });

  // A-51: classification can only start when a detection finishes, about every 70 ms on the
  // reference device (with 33 ms detections on a 320 px copy). Each such frame must not wait for
  // the next detection after it is due.
  it.each([60, 69, 80])('classifies at least 8 times a second when detections finish every %i ms (SC-002, A-51)', async (interval) => {
    const h = harness();
    let classified = 0;
    const seconds = 5;
    for (let t = 0; t < seconds * 1000; t += interval) if ((await h.pipeline.process(frame(t))) === 'classified') classified++;
    expect(classified).toBeGreaterThanOrEqual(8 * seconds);
    expect(classified).toBeLessThanOrEqual(10 * seconds + 1);
  });

  it('failed: a detection or inference error drops the frame and keeps the lines', async () => {
    const h = harness();
    await h.pipeline.process(frame(0));
    h.detect.mockRejectedValueOnce(new Error('ml kit'));
    await expect(h.pipeline.process(frame(200))).resolves.toBe('failed');
    h.classify.mockRejectedValueOnce(new Error('tflite'));
    await expect(h.pipeline.process(frame(400))).resolves.toBe('failed');
    expect(h.pipeline.state.lines).toEqual(['a=1']);
    expect(h.pipeline.state.analysisError).toBe(false);
  });

  it('dropped: concurrent calls run only the first; the rest never call the ports (FR-015)', async () => {
    const h = harness();
    let release: (faces: Rect[]) => void = () => undefined;
    h.detect.mockImplementationOnce(() => new Promise<Rect[]>((resolve) => (release = resolve)));
    const first = h.pipeline.process(frame(0));
    const second = h.pipeline.process(frame(10));
    const third = h.pipeline.process(frame(20));
    await expect(second).resolves.toBe('dropped');
    await expect(third).resolves.toBe('dropped');
    release([FACE]);
    await expect(first).resolves.toBe('classified');
    expect(h.detect).toHaveBeenCalledTimes(1);
    expect(h.classify).toHaveBeenCalledTimes(1);
    expect(h.pipeline.state.metrics.droppedFrames).toBe(2);
  });

  // T105: detection and classification are separate stages, each taking one frame at a time, so
  // ML Kit can detect the next frame while the models classify the current one (research A-49).
  it('detects the next frame while the current one is classified, without queueing (FR-015 amended, T105)', async () => {
    const h = harness();
    let release: (s: Scores) => void = () => undefined;
    h.classify.mockImplementationOnce(() => new Promise<Scores>((resolve) => (release = resolve)));
    const first = h.pipeline.process(frame(0));
    await new Promise((resolve) => setImmediate(resolve));
    expect(h.classify).toHaveBeenCalledTimes(1);
    // The classifier is busy: the next frame is still detected and boxed, and held (A-52), not queued.
    const second = h.pipeline.process(frame(120, 1));
    await expect(second).resolves.toBe('tracked');
    expect(h.detect).toHaveBeenCalledTimes(2);
    expect(h.classify).toHaveBeenCalledTimes(1);
    expect(h.pipeline.state.metrics.boxUpdatesPerSecond).toBeGreaterThan(0);
    // A third frame while the second is being detected is dropped as before.
    let releaseDetect: (faces: Rect[]) => void = () => undefined;
    h.detect.mockImplementationOnce(() => new Promise<Rect[]>((resolve) => (releaseDetect = resolve)));
    const third = h.pipeline.process(frame(130, 2));
    await expect(h.pipeline.process(frame(140, 3))).resolves.toBe('dropped');
    release({ a: 1 });
    await expect(first).resolves.toBe('classified');
    expect(h.pipeline.state.lines).toEqual(['a=1']);
    // The held frame (120 ms, due) was classified as soon as the stage was free (A-52).
    expect(h.classify).toHaveBeenCalledTimes(2);
    expect(h.classify.mock.calls[1]?.[1]).toEqual(buildInputTensor(cropFace(frame(120, 1), FACE, 'shoulders')));
    releaseDetect([FACE]);
    // 130 ms is not due yet after the run at 120 ms: tracked only.
    await expect(third).resolves.toBe('tracked');
    expect(h.classify).toHaveBeenCalledTimes(2);
  });

  it('holds only the latest due face while classification is busy, and a reset discards it (A-52)', async () => {
    const h = harness();
    let release: (s: Scores) => void = () => undefined;
    h.classify.mockImplementationOnce(() => new Promise<Scores>((resolve) => (release = resolve)));
    const first = h.pipeline.process(frame(0));
    await new Promise((resolve) => setImmediate(resolve));
    await expect(h.pipeline.process(frame(100, 1))).resolves.toBe('tracked');
    await expect(h.pipeline.process(frame(170, 2))).resolves.toBe('tracked');
    release({ a: 1 });
    await expect(first).resolves.toBe('classified');
    // Only the newer of the two held faces is classified.
    expect(h.classify).toHaveBeenCalledTimes(2);
    expect(h.classify.mock.calls[1]?.[1]).toEqual(buildInputTensor(cropFace(frame(170, 2), FACE, 'shoulders')));

    let releaseAgain: (s: Scores) => void = () => undefined;
    h.classify.mockImplementationOnce(() => new Promise<Scores>((resolve) => (releaseAgain = resolve)));
    const fourth = h.pipeline.process(frame(300, 3));
    await new Promise((resolve) => setImmediate(resolve));
    await expect(h.pipeline.process(frame(400, 4))).resolves.toBe('tracked');
    h.pipeline.reset('retry');
    releaseAgain({ a: 1 });
    await expect(fourth).resolves.toBe('dropped');
    expect(h.classify).toHaveBeenCalledTimes(3);
  });

  it('a reset while one frame is classified and the next is detected publishes neither stale result (T105)', async () => {
    const h = harness();
    let release: (s: Scores) => void = () => undefined;
    h.classify.mockImplementationOnce(() => new Promise<Scores>((resolve) => (release = resolve)));
    const first = h.pipeline.process(frame(0));
    await new Promise((resolve) => setImmediate(resolve));
    h.detect.mockResolvedValueOnce([]);
    await expect(h.pipeline.process(frame(120, 1))).resolves.toBe('no-face');
    release({ a: 1 });
    await expect(first).resolves.toBe('dropped');
    expect(h.pipeline.state).toMatchObject({ lines: [], noFace: true, box: null });
  });

  it('boxes and classifies only the largest of several faces (US1 AC4)', async () => {
    const small: Rect = { left: 5, top: 5, right: 20, bottom: 20 };
    const h = harness({ faces: [small, FACE] });
    await h.pipeline.process(frame(0));
    expect(h.pipeline.state.box).toEqual(expandedBoundingBox(FACE, W, H, 'shoulders'));
    expect(h.classify.mock.calls[0]?.[1]).toEqual(buildInputTensor(cropFace(frame(0), FACE, 'shoulders')));
  });

  it('a static input gives identical lines once the window is full (US1 AC5, SC-005)', async () => {
    const h = harness({ classifier: AGE, scores: Object.fromEntries(AGE_MODEL5_LABELS.map((l, i) => [l, (i % 7) / 100])) });
    const lines: string[][] = [];
    for (let t = 0; t <= 12_000; t += 100) {
      await h.pipeline.process(frame(t));
      if (t >= 5000) lines.push([...h.pipeline.state.lines]);
    }
    expect(new Set(lines.map((l) => l.join('|'))).size).toBe(1);
    expect(lines[0]?.[0]).toMatch(/^Apparent age: /);
  });

  it('publishes "<classifier name>. <lines>" as the accessible text (FR-030)', async () => {
    const h = harness({ classifier: AGE, scores: Object.fromEntries(AGE_MODEL5_LABELS.map((l) => [l, l === '8' ? 0.9 : 0])) });
    await h.pipeline.process(frame(0));
    expect(h.pipeline.state.lines).toEqual(['Apparent age: 8']);
    expect(h.pipeline.state.accessibleText).toBe('Age. Apparent age: 8');
  });

  it('has empty accessible text while a face is tracked before the first result', async () => {
    const h = harness();
    h.classify.mockRejectedValueOnce(new Error('x'));
    await h.pipeline.process(frame(0));
    expect(h.pipeline.state.box).not.toBeNull();
    expect(h.pipeline.state.accessibleText).toBe('');
  });

  it('subscribers get every published state', async () => {
    const h = harness();
    await h.pipeline.process(frame(0));
    expect(h.states.length).toBeGreaterThanOrEqual(2);
    expect(h.states.at(-1)).toBe(h.pipeline.state);
  });
});

describe('LivePipeline resets (FR-018, SC-005)', () => {
  /** After a reset no earlier sample may affect a later result, and the throttle is cleared. */
  async function proveReset(trigger: (h: Harness) => Promise<void> | void) {
    const h = harness();
    h.classify.mockResolvedValue({ a: 1 });
    await h.pipeline.process(frame(0));
    await h.pipeline.process(frame(100));
    expect(h.pipeline.state.lines).toEqual(['a=1']);
    await trigger(h);
    expect(h.pipeline.state.lines).toEqual([]);
    h.classify.mockResolvedValue({ a: 0 });
    // 10 ms after the last classification: classified only because the throttle was cleared.
    await expect(h.pipeline.process(frame(110))).resolves.toBe('classified');
    expect(h.pipeline.state.lines).toEqual(['a=0']);
  }

  it.each(RESET_REASONS)('reset %s', async (reason) => {
    await proveReset((h) => h.pipeline.reset(reason));
  });

  it('reset no-face through a processed frame with no face', async () => {
    await proveReset(async (h) => {
      h.detect.mockResolvedValueOnce([]);
      await expect(h.pipeline.process(frame(105))).resolves.toBe('no-face');
    });
  });

  it('reset classifier-changed through setClassifier with a different classifier', async () => {
    await proveReset((h) => h.pipeline.setClassifier({ ...ECHO, id: 'other' }));
  });

  it('setClassifier with the same classifier does not reset', async () => {
    const h = harness();
    await h.pipeline.process(frame(0));
    h.pipeline.setClassifier(ECHO);
    expect(h.pipeline.state.lines).toEqual(['a=1']);
  });

  it('reset analysis-time-changed through setSettings; other setting changes do not reset', async () => {
    await proveReset((h) => h.pipeline.setSettings({ ...DEFAULT_LIVE_SETTINGS, analysisTimeS: 3 }));
    const h = harness();
    await h.pipeline.process(frame(0));
    h.pipeline.setSettings({ ...DEFAULT_LIVE_SETTINGS, boxColor: '#FF0000', fontScale: 2 });
    expect(h.pipeline.state.lines).toEqual(['a=1']);
  });

  it('a frame in flight during a reset never publishes its result afterwards', async () => {
    const h = harness();
    let release: (s: Scores) => void = () => undefined;
    h.classify.mockImplementationOnce(() => new Promise<Scores>((resolve) => (release = resolve)));
    const inFlight = h.pipeline.process(frame(0));
    await Promise.resolve();
    await Promise.resolve();
    h.pipeline.reset('lens-switched');
    release({ a: 1 });
    await expect(inFlight).resolves.toBe('dropped');
    expect(h.pipeline.state.lines).toEqual([]);
    h.classify.mockResolvedValue({ a: 0 });
    await h.pipeline.process(frame(10));
    expect(h.pipeline.state.lines).toEqual(['a=0']);
  });

  it('reports the first-result latency from the first face frame to publication on the clock (T104)', async () => {
    let clock = 0;
    const h = harness({ now: () => clock });
    h.classify.mockImplementationOnce(() => {
      clock = 380;
      return Promise.resolve({ a: 1 });
    });
    await h.pipeline.process(frame(0));
    expect(h.pipeline.state.metrics.firstResultMs).toBe(380);
  });

  it('camera-restarted also resets the metrics', async () => {
    const h = harness();
    await h.pipeline.process(frame(0));
    h.pipeline.reset('camera-restarted');
    expect(h.pipeline.state.metrics.processedFrames).toBe(0);
    expect(h.pipeline.state.metrics.firstResultMs).toBeNull();
  });
});

describe('LivePipeline top labels (FR-039)', () => {
  it('keeps only the current top two, each averaged over the samples where it appeared', async () => {
    const h = harness({ classifier: { ...ECHO, topLabels: 2 } });
    h.classify.mockResolvedValueOnce({ a: 0.5, b: 0.3, c: 0.2 });
    await h.pipeline.process(frame(0));
    expect(h.pipeline.state.lines).toEqual(['a=0.5', `b=${Math.fround(0.3)}`]);
    h.classify.mockResolvedValueOnce({ a: 0.1, b: 0.3, c: 0.6 });
    await h.pipeline.process(frame(100));
    expect(h.pipeline.state.lines).toEqual([`b=${Math.fround(0.3)}`, `c=${Math.fround(0.6)}`]);
  });

  it('keepTopLabels keeps the highest scores in their original order', () => {
    expect(keepTopLabels({ a: 0.1, b: 0.5, c: 0.4 }, 2)).toEqual({ b: 0.5, c: 0.4 });
    expect(Object.keys(keepTopLabels({ x: 0.2, y: 0.2, z: 0.2 }, 2))).toEqual(['x', 'y']);
  });
});

describe('LivePipeline analysis errors (A-3, A-24)', () => {
  it('sets analysisError after failures spanning a whole window once a face was seen, and clears it on success', async () => {
    const h = harness();
    await h.pipeline.process(frame(0));
    h.classify.mockRejectedValue(new Error('tflite'));
    await h.pipeline.process(frame(100));
    await h.pipeline.process(frame(2000));
    expect(h.pipeline.state.analysisError).toBe(false);
    await h.pipeline.process(frame(5100));
    expect(h.pipeline.state.analysisError).toBe(true);
    h.classify.mockResolvedValue({ a: 1 });
    await h.pipeline.process(frame(5200));
    expect(h.pipeline.state.analysisError).toBe(false);
  });

  it('replaces the result with the error: lines and accessible text empty, the box keeps tracking (Edge Cases "Inference fails")', async () => {
    const h = harness();
    await h.pipeline.process(frame(0));
    expect(h.pipeline.state.accessibleText).toBe('Echo. a=1');
    h.classify.mockRejectedValue(new Error('tflite'));
    for (const t of [100, 2000, 5100]) await h.pipeline.process(frame(t));
    expect(h.pipeline.state.analysisError).toBe(true);
    expect(h.pipeline.state.lines).toEqual([]);
    expect(h.pipeline.state.accessibleText).toBe('');
    expect(h.pipeline.state.noFace).toBe(false);
    expect(h.pipeline.state.box).toEqual(expandedBoundingBox(FACE, W, H, 'shoulders'));
    // Further failed frames keep the result hidden and the box tracking.
    await h.pipeline.process(frame(5300));
    expect(h.pipeline.state.lines).toEqual([]);
    expect(h.pipeline.state.box).not.toBeNull();
    // The next successful classification restores the result.
    h.classify.mockResolvedValue({ a: 1 });
    await h.pipeline.process(frame(5400));
    expect(h.pipeline.state.analysisError).toBe(false);
    expect(h.pipeline.state.lines).toEqual(['a=1']);
    expect(h.pipeline.state.accessibleText).toBe('Echo. a=1');
  });

  it('a model-load failure after a result clears the lines and the accessible text (A-24)', async () => {
    const h = harness();
    await h.pipeline.process(frame(0));
    expect(h.pipeline.state.lines).toEqual(['a=1']);
    h.pipeline.setModelError(true);
    expect(h.pipeline.state.analysisError).toBe(true);
    expect(h.pipeline.state.lines).toEqual([]);
    expect(h.pipeline.state.accessibleText).toBe('');
  });

  it('never sets analysisError for failures before any face', async () => {
    const h = harness();
    h.detect.mockRejectedValue(new Error('ml kit'));
    for (let t = 0; t <= 20_000; t += 1000) await h.pipeline.process(frame(t));
    expect(h.pipeline.state.analysisError).toBe(false);
  });

  it('a model-load failure shows the analysis error at once, until a retry', () => {
    const h = harness();
    h.pipeline.setModelError(true);
    expect(h.pipeline.state.analysisError).toBe(true);
    h.pipeline.reset('retry');
    expect(h.pipeline.state.analysisError).toBe(false);
  });

  it('a model-load failure belongs to its classifier: switching classifier clears it (T100, A-24)', async () => {
    const h = harness();
    h.pipeline.setModelError(true);
    h.pipeline.setClassifier({ ...ECHO, id: 'other' });
    expect(h.pipeline.state.analysisError).toBe(false);
    await h.pipeline.process(frame(0));
    expect(h.pipeline.state.lines).toEqual(['a=1']);
  });

  it('process never rejects, even when a display rule throws', async () => {
    const h = harness({
      classifier: {
        ...ECHO,
        display: () => {
          throw new Error('bad rule');
        },
      },
    });
    await expect(h.pipeline.process(frame(0))).resolves.toBe('failed');
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a non-Error rejection must be handled too
    h.classify.mockImplementationOnce(() => Promise.reject('not an Error'));
    await expect(h.pipeline.process(frame(100))).resolves.toBe('failed');
  });
});

describe('LivePipeline multi-model classifiers and display context (003 contracts/classifiers.md § Pipeline)', () => {
  const TWO: ClassifierDefinition = {
    ...ECHO,
    id: 'two',
    models: [
      { model: 'HeadwearModel3', cropMode: 'shoulders' },
      { model: 'JawModel5', cropMode: 'shoulders' },
    ],
    display: (averaged) => [...averaged.keys()].map((m) => `${m}:${Object.keys(averaged.get(m) ?? {}).join(',')}`),
  };

  it('runs every model on one tensor built from the primary crop, and averages each model separately', async () => {
    const h = harness({ classifier: TWO });
    h.classify.mockImplementation((model) => Promise.resolve<Scores>(model === 'HeadwearModel3' ? { Hat: 1 } : { Beard: 1 }));
    await expect(h.pipeline.process(frame(0))).resolves.toBe('classified');
    expect(h.classify.mock.calls.map((c) => c[0])).toEqual(['HeadwearModel3', 'JawModel5']);
    const tensor = buildInputTensor(cropFace(frame(0), FACE, 'shoulders'));
    for (const call of h.classify.mock.calls) expect(call[1]).toEqual(tensor);
    expect(h.pipeline.state.box).toEqual(expandedBoundingBox(FACE, W, H, 'shoulders'));
    expect(h.pipeline.state.lines).toEqual(['HeadwearModel3:Hat', 'JawModel5:Beard']);
  });

  it('fails the frame when any model fails', async () => {
    const h = harness({ classifier: TWO });
    h.classify.mockImplementation((model) => (model === 'JawModel5' ? Promise.reject(new Error('jaw')) : Promise.resolve({ Hat: 1 })));
    await expect(h.pipeline.process(frame(0))).resolves.toBe('failed');
  });

  function capturing(gendered: boolean): { classifier: ClassifierDefinition; seen: DisplayContext[] } {
    const seen: DisplayContext[] = [];
    return { seen, classifier: { ...ECHO, gendered, display: (_a, c) => (seen.push(c), ['x']) } };
  }

  it('passes messages, locale and the masculine form when the locale is not gendered (FR-026)', async () => {
    const { classifier, seen } = capturing(true);
    const h = harness({ classifier, locale: 'en' });
    await h.pipeline.process(frame(0));
    expect(h.classify.mock.calls.map((c) => c[0])).toEqual(['AgeModel5']);
    expect(seen[0]).toMatchObject({ locale: 'en', form: 'masculine' });
    expect(seen[0]?.messages('classifier.age')).toBe('Age');
  });

  it('defaults the locale to en', async () => {
    const { classifier, seen } = capturing(false);
    const h = harness({ classifier });
    await h.pipeline.process(frame(0));
    expect(seen[0]?.locale).toBe('en');
  });

  it.each([
    [{ Female: 0.8, Male: 0.2 }, 'feminine'],
    [{ Female: 0.2, Male: 0.8 }, 'masculine'],
  ] as const)('in a gendered locale, runs GenderModel2 on the same tensor and picks the form from %o (T109)', async (gender, form) => {
    const { classifier, seen } = capturing(true);
    const h = harness({ classifier, locale: 'es', genderedLocale: true });
    h.classify.mockImplementation((model) => Promise.resolve<Scores>(model === 'GenderModel2' ? { ...gender } : { a: 1 }));
    await h.pipeline.process(frame(0));
    expect(h.classify.mock.calls.map((c) => c[0])).toEqual(['AgeModel5', 'GenderModel2']);
    expect(h.classify.mock.calls[1]?.[1]).toEqual(h.classify.mock.calls[0]?.[1]);
    expect(seen[0]).toMatchObject({ locale: 'es', form });
  });

  it('reuses the classifier own GenderModel2 output instead of running it twice', async () => {
    const seen: DisplayContext[] = [];
    const gender: ClassifierDefinition = { ...ECHO, gendered: true, models: [{ model: 'GenderModel2', cropMode: 'shoulders' }], display: (_a, c) => (seen.push(c), ['x']) };
    const h = harness({ classifier: gender, locale: 'es', genderedLocale: true });
    h.classify.mockResolvedValue({ Female: 0.9, Male: 0.1 });
    await h.pipeline.process(frame(0));
    expect(h.classify).toHaveBeenCalledTimes(1);
    expect(seen[0]?.form).toBe('feminine');
  });

  it('does not run GenderModel2 for ungendered classifiers in a gendered locale', async () => {
    const { classifier, seen } = capturing(false);
    const h = harness({ classifier, locale: 'es', genderedLocale: true });
    await h.pipeline.process(frame(0));
    expect(h.classify.mock.calls.map((c) => c[0])).toEqual(['AgeModel5']);
    expect(seen[0]?.form).toBe('masculine');
  });

  it('fails the frame when the gender-form model fails', async () => {
    const { classifier } = capturing(true);
    const h = harness({ classifier, locale: 'es', genderedLocale: true });
    h.classify.mockImplementation((model) => (model === 'GenderModel2' ? Promise.reject(new Error('g')) : Promise.resolve({ a: 1 })));
    await expect(h.pipeline.process(frame(0))).resolves.toBe('failed');
  });

  it('renders real Spanish results through the Age rule', async () => {
    const pipeline = new LivePipeline(
      { detectFaces: () => Promise.resolve([FACE]), classify: () => Promise.resolve(Object.fromEntries(AGE_MODEL5_LABELS.map((l) => [l, l === '30' ? 0.9 : 0]))) },
      { classifier: AGE, settings: DEFAULT_LIVE_SETTINGS, messages: messagesFor('es'), locale: 'es', genderedLocale: true },
    );
    await pipeline.process(frame(0));
    expect(pipeline.state.lines).toEqual(['Edad aparente: 30']);
  });
});

describe('LivePipeline displayed frame (005 data-model.md § Live screen additions, research A-6; tasks T010)', () => {
  const numbered = (sequence: number): Frame => ({ ...frame(sequence * 100, sequence), sequence });

  it('publishes the exact frame whose detection produced the box and frame size, null with no box', async () => {
    const h = harness();
    expect(h.pipeline.state.frame).toBeNull();
    const f0 = numbered(0);
    await h.pipeline.process(f0);
    expect(h.pipeline.state.frame).toBe(f0);
    expect(h.pipeline.state.frameSize).toEqual({ width: f0.width, height: f0.height });
    expect(h.pipeline.state.box).not.toBeNull();
    for (const state of h.states) expect(state.frame === null).toBe(state.box === null);
    h.detect.mockResolvedValueOnce([]);
    await h.pipeline.process(numbered(1));
    expect(h.pipeline.state).toMatchObject({ box: null, frame: null });
    h.pipeline.reset('retry');
    expect(h.pipeline.state.frame).toBeNull();
  });

  it('pairs the published frame with the frame that produced the lines when the result changes every frame (SC-002)', async () => {
    let n = 0;
    const h = harness();
    // Each classification gives a different score, so the lines change on every frame.
    h.classify.mockImplementation(() => Promise.resolve({ [`seq${n}`]: 1 }));
    const producedBy = new Map<string, number>();
    for (let i = 0; i < 20; i++) {
      n = i;
      const f = numbered(i);
      await expect(h.pipeline.process(f)).resolves.toBe('classified');
      const { lines, frame: shown } = h.pipeline.state;
      producedBy.set(lines.join('|'), i);
      expect(shown?.sequence).toBe(i);
      expect(lines.some((l) => l.startsWith(`seq${i}=`))).toBe(true);
    }
    expect(producedBy.size).toBe(20);
  });
});

// 008 US5 AC3, spec Edge Cases, FR-015 (tasks T034).
describe('LivePipeline localization', () => {
  it('builds the accessibility text from a11y.result and a11y.lineSeparator', async () => {
    const h = harness({ scores: { a: 1, b: 2 } });
    const fake = ((key: string, params?: Readonly<Record<string, string | number>>) => {
      if (key === 'a11y.result') return `${String(params?.classifier)} | ${String(params?.lines)}`;
      if (key === 'a11y.lineSeparator') return ' / ';
      return EN(key as never, params);
    }) as typeof EN;
    h.pipeline.setLocalization({ messages: fake, formatLocale: 'en', genderedLocale: false });
    await h.pipeline.process(frame(0));
    expect(h.pipeline.state.accessibleText).toBe('Echo | a=1 / b=2');
  });

  it('setLocalization takes effect on the next frame and keeps the averaging window', async () => {
    const de = messagesFor('de');
    const switched = harness({ classifier: AGE, scores: { '8': 0.3, '5': 0.3 } });
    await switched.pipeline.process(frame(0));
    expect(switched.pipeline.state.lines[0]).toBe('Apparent age: 5 years (5 to 8)');
    switched.pipeline.setLocalization({ messages: de, formatLocale: 'de', genderedLocale: true });
    // Nothing changes until the next frame.
    expect(switched.pipeline.state.lines[0]).toBe('Apparent age: 5 years (5 to 8)');
    // A pipeline that was German from the start, fed the same frames, gives the same German lines:
    // the switch kept the averaging window.
    const german = new LivePipeline({ detectFaces: () => Promise.resolve([FACE]), classify: jest.fn<(m: ModelName, t: Uint8Array) => Promise<Scores>>().mockResolvedValueOnce({ '8': 0.3, '5': 0.3 }).mockResolvedValue({ '12': 0.2, '8': 0.25 }) }, {
      classifier: AGE,
      settings: { ...DEFAULT_LIVE_SETTINGS, analysisTimeS: 5 },
      messages: de,
      locale: 'de',
      genderedLocale: true,
    });
    await german.process(frame(0));
    switched.classify.mockResolvedValue({ '12': 0.2, '8': 0.25 });
    await switched.pipeline.process(frame(100));
    await german.process(frame(100));
    expect(switched.pipeline.state.lines).toEqual(german.state.lines);
    expect(switched.pipeline.state.lines[0]?.startsWith(de('result.apparent_age'))).toBe(true);
    expect(switched.pipeline.state.accessibleText.startsWith(`${de('classifier.age')}. `)).toBe(true);
  });

});
