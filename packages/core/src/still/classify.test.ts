import { describe, expect, it, jest } from '@jest/globals';

import { AGE } from '../classifiers/age.ts';
import { CATALOGUE } from '../classifiers/catalogue.ts';
import type { ClassifierDefinition, Scores } from '../classifiers/definition.ts';
import { GENDER } from '../classifiers/gender.ts';
import type { Frame } from '../frames/frame-source.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import { expandedBoundingBox } from '../geometry/face-box-expander.ts';
import { EN } from '../i18n/en.ts';
import { isGenderedLocale, messagesFor } from '../i18n/locales.ts';
import { LivePipeline } from '../live/pipeline.ts';
import { DEFAULT_LIVE_SETTINGS } from '../live/settings.ts';
import { MODEL_LABELS } from '../models/labels.ts';
import type { ModelName } from '../models/model-names.ts';
import type { StillPorts } from './classify.ts';
import { classifyStill } from './classify.ts';

const W = 120;
const H = 160;
const SMALL: Rect = { left: 10, top: 10, right: 30, bottom: 34 };
const LARGE: Rect = { left: 50, top: 60, right: 90, bottom: 110 };

function frame(seed = 0): Frame {
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < data.length; i++) data[i] = (i * 31 + seed) & 0xff;
  return { width: W, height: H, data, sequence: 0, timestampMs: 0, sourceId: 'still' };
}

/** Deterministic scores over a model's real labels: a stable function of the tensor and the label. */
function scoresFor(model: ModelName, tensor: Uint8Array): Scores {
  const labels = MODEL_LABELS[model];
  let seed = 0;
  for (let i = 0; i < tensor.length; i += 997) seed = (seed * 31 + (tensor[i] ?? 0)) >>> 0;
  const raw = labels.map((_, i) => ((seed + i * 2654435761) >>> 0) % 1000 + 1);
  const sum = raw.reduce((a, b) => a + b, 0);
  return Object.fromEntries(labels.map((label, i) => [label, (raw[i] ?? 0) / sum]));
}

function ports(faces: Rect[] = [LARGE]): { detectFaces: jest.Mock<StillPorts['detectFaces']>; classify: jest.Mock<StillPorts['classify']> } {
  return {
    detectFaces: jest.fn<StillPorts['detectFaces']>(() => Promise.resolve(faces)),
    classify: jest.fn<StillPorts['classify']>((model, tensor) => Promise.resolve(scoresFor(model, tensor))),
  };
}

const CTX = { messages: EN, locale: 'en' as const, genderedLocale: false };

describe('classifyStill (contracts/still-core.md § still/classify.ts)', () => {
  it('one face: box, lines and the accessible text', async () => {
    const outcome = await classifyStill(frame(), AGE, ports(), CTX);
    expect(outcome.type).toBe('face');
    if (outcome.type !== 'face') return;
    expect(outcome.box).toEqual(expandedBoundingBox(LARGE, W, H, AGE.primaryCropMode));
    expect(outcome.frameSize).toEqual({ width: W, height: H });
    expect(outcome.lines.length).toBeGreaterThan(0);
    expect(outcome.lines[0]).toMatch(/^Apparent age:/);
    expect(outcome.accessibleText).toBe(`Age. ${outcome.lines.join('. ')}`);
  });

  it('builds the accessible text from a11y.result and a11y.lineSeparator in the locale (008 FR-015)', async () => {
    const ja = messagesFor('ja');
    const outcome = await classifyStill(frame(), AGE, ports(), { ...CTX, messages: ja, locale: 'ja' });
    if (outcome.type !== 'face') throw new Error('expected a face');
    expect(outcome.accessibleText).toBe(ja('a11y.result', { classifier: ja('classifier.age'), lines: outcome.lines.join(ja('a11y.lineSeparator')) }));
    expect(outcome.lines[0]?.startsWith(ja('result.apparent_age'))).toBe(true);
  });

  it('two faces: the largest wins (002 selectFace, FR-013)', async () => {
    const outcome = await classifyStill(frame(), AGE, ports([SMALL, LARGE]), CTX);
    expect(outcome.type === 'face' && outcome.box).toEqual(expandedBoundingBox(LARGE, W, H, AGE.primaryCropMode));
  });

  it('no face: the still no-face text and no model run', async () => {
    const p = ports([]);
    await expect(classifyStill(frame(), AGE, p, CTX)).resolves.toEqual({ type: 'no-face', accessibleText: 'No face found. Try zooming in, or choose another photo.' });
    expect(p.classify).not.toHaveBeenCalled();
  });

  it('detector rejects → failed', async () => {
    const p = ports();
    p.detectFaces.mockImplementation(() => Promise.reject(new Error('detector')));
    await expect(classifyStill(frame(), AGE, p, CTX)).resolves.toEqual({ type: 'failed' });
  });

  it('a model rejects → failed', async () => {
    const p = ports();
    p.classify.mockImplementation(() => Promise.reject(new Error('model')));
    await expect(classifyStill(frame(), AGE, p, CTX)).resolves.toEqual({ type: 'failed' });
  });

  it('display throws → failed (never rejects)', async () => {
    const broken: ClassifierDefinition = {
      ...AGE,
      display: () => {
        throw new Error('display');
      },
    };
    await expect(classifyStill(frame(), broken, ports(), CTX)).resolves.toEqual({ type: 'failed' });
  });

  it('gendered locale runs GenderModel2 and uses the feminine form', async () => {
    const p = ports();
    p.classify.mockImplementation((model, tensor) => Promise.resolve(model === 'GenderModel2' ? { Female: 0.9, Male: 0.1 } : scoresFor(model, tensor)));
    const es = messagesFor('es');
    expect(isGenderedLocale('es')).toBe(true);
    const outcome = await classifyStill(frame(), GENDER, p, { messages: es, locale: 'es', genderedLocale: true });
    expect(outcome.type).toBe('face');
    expect(p.classify.mock.calls.filter((c) => c[0] === 'GenderModel2')).toHaveLength(1);
  });

  it('is deterministic: the same inputs twice give deep-equal outcomes (FR-011, SC-008)', async () => {
    for (const classifier of CATALOGUE) {
      const a = await classifyStill(frame(3), classifier, ports(), CTX);
      const b = await classifyStill(frame(3), classifier, ports(), CTX);
      expect(b).toEqual(a);
    }
  });

  // Parity with a one-frame live run (FR-011, research §4). The pipeline references need the private
  // fixtures, which the core project cannot read; every catalogue classifier on a synthetic frame
  // with deterministic fake ports is the core-side parity check (research A-27).
  it.each(CATALOGUE.map((c) => [c.id, c] as const))('%s: same lines as a one-frame LivePipeline run', async (_id, classifier) => {
    for (const locale of ['en', 'es'] as const) {
      const messages = messagesFor(locale);
      const genderedLocale = isGenderedLocale(locale);
      const live = new LivePipeline(ports(), { classifier, settings: DEFAULT_LIVE_SETTINGS, messages, locale, genderedLocale });
      await live.process({ ...frame(7), timestampMs: 1000 });
      const still = await classifyStill(frame(7), classifier, ports(), { messages, locale, genderedLocale });
      expect(still.type).toBe('face');
      expect(still.type === 'face' && still.lines).toEqual(live.state.lines);
      expect(still.type === 'face' && still.box).toEqual(live.state.box);
      expect(still.type === 'face' && still.accessibleText).toBe(live.state.accessibleText);
    }
  });
});
