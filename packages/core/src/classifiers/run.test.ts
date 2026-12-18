import { describe, expect, it, jest } from '@jest/globals';

import type { Frame } from '../frames/frame-source.ts';
import { cropFace } from '../geometry/bitmap-cropper.ts';
import type { Rect } from '../geometry/face-box-expander.ts';
import { buildInputTensor } from '../models/input-tensor.ts';
import type { ModelName } from '../models/model-names.ts';
import { CHARACTER } from './character.ts';
import type { ClassifierDefinition, Scores } from './definition.ts';
import { EMOTIONS } from './emotions.ts';
import { GENDER } from './gender.ts';
import { ClassifierRunCancelled, keepTopLabels, runClassifier } from './run.ts';

const W = 100;
const H = 80;
const FACE: Rect = { left: 40, top: 20, right: 60, bottom: 45 };

function frame(): Frame {
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < data.length; i++) data[i] = (i * 13) & 0xff;
  return { width: W, height: H, data, sequence: 0, timestampMs: 0, sourceId: 'test' };
}

const TWO_MODELS: ClassifierDefinition = {
  id: 'two',
  nameKey: 'classifier.age',
  fixedName: 'Two',
  models: [
    { model: 'AgeModel5', cropMode: 'face' },
    { model: 'EmotionsModel1600', cropMode: 'face' },
  ],
  primaryCropMode: 'face',
  tier: 'free',
  gendered: false,
  display: () => [],
};

type ClassifyMock = jest.Mock<(model: ModelName, tensor: Uint8Array) => Promise<Scores>>;

function ports(scores: (model: ModelName) => Scores = () => ({ a: 0.2, b: 0.5, c: 0.3 })): { classify: ClassifyMock } {
  return { classify: jest.fn<(model: ModelName, tensor: Uint8Array) => Promise<Scores>>((model) => Promise.resolve(scores(model))) };
}

const GENDER_FEMALE: Scores = { Female: 0.9, Male: 0.1 };

describe('runClassifier (contracts/still-core.md § classifiers/run.ts)', () => {
  it('builds one tensor from the primary crop and runs every model in order', async () => {
    const p = ports();
    const run = await runClassifier(frame(), FACE, TWO_MODELS, p, { genderedLocale: false });
    expect(p.classify.mock.calls.map((c) => c[0])).toEqual(['AgeModel5', 'EmotionsModel1600']);
    const expected = buildInputTensor(cropFace(frame(), FACE, 'face'));
    expect(p.classify.mock.calls[0]?.[1]).toEqual(expected);
    // One tensor object shared by every model.
    expect(p.classify.mock.calls[1]?.[1]).toBe(p.classify.mock.calls[0]?.[1]);
    expect([...run.scores.keys()]).toEqual(['AgeModel5', 'EmotionsModel1600']);
    expect(run.form).toBe('masculine');
  });

  it('keeps the top labels when the classifier sets topLabels', async () => {
    const scores = { a: 0.1, b: 0.5, c: 0.3, d: 0.1 };
    const run = await runClassifier(frame(), FACE, EMOTIONS, ports(() => scores), { genderedLocale: false });
    const model = EMOTIONS.models[0]?.model;
    if (!model) throw new Error('model');
    expect(run.scores.get(model)).toEqual(keepTopLabels(scores, EMOTIONS.topLabels ?? 0));
    expect(Object.keys(run.scores.get(model) ?? {})).toEqual(['b', 'c']);
  });

  it('reuses GenderModel2 when the classifier runs it (Gender)', async () => {
    const p = ports(() => GENDER_FEMALE);
    const run = await runClassifier(frame(), FACE, GENDER, p, { genderedLocale: true });
    expect(p.classify.mock.calls.filter((c) => c[0] === 'GenderModel2')).toHaveLength(1);
    expect(run.form).toBe('feminine');
  });

  it('runs GenderModel2 once for the form when the classifier does not (Character)', async () => {
    const p = ports((model) => (model === 'GenderModel2' ? GENDER_FEMALE : { a: 1 }));
    const run = await runClassifier(frame(), FACE, CHARACTER, p, { genderedLocale: true });
    expect(p.classify.mock.calls.map((c) => c[0])).toEqual([...CHARACTER.models.map((m) => m.model), 'GenderModel2']);
    expect(run.form).toBe('feminine');
    expect(run.scores.has('GenderModel2')).toBe(false);
  });

  it('skips the form model when the locale is not gendered', async () => {
    const p = ports((model) => (model === 'GenderModel2' ? GENDER_FEMALE : { a: 1 }));
    const run = await runClassifier(frame(), FACE, CHARACTER, p, { genderedLocale: false });
    expect(p.classify.mock.calls.map((c) => c[0])).not.toContain('GenderModel2');
    expect(run.form).toBe('masculine');
  });

  it('rejects when any model rejects', async () => {
    const p = ports();
    p.classify.mockImplementationOnce(() => Promise.resolve({ a: 1 })).mockImplementationOnce(() => Promise.reject(new Error('boom')));
    await expect(runClassifier(frame(), FACE, TWO_MODELS, p, { genderedLocale: false })).rejects.toThrow('boom');
  });

  it('rejects when the form model rejects', async () => {
    const p = ports((model) => (model === 'GenderModel2' ? GENDER_FEMALE : { a: 1 }));
    p.classify.mockImplementation((model) => (model === 'GenderModel2' ? Promise.reject(new Error('form')) : Promise.resolve({ a: 1 })));
    await expect(runClassifier(frame(), FACE, CHARACTER, p, { genderedLocale: true })).rejects.toThrow('form');
  });

  it('stops after the model run during which it was cancelled', async () => {
    const p = ports();
    let cancelled = false;
    p.classify.mockImplementation(() => {
      cancelled = true;
      return Promise.resolve({ a: 1 });
    });
    await expect(runClassifier(frame(), FACE, TWO_MODELS, p, { genderedLocale: false, cancelled: () => cancelled })).rejects.toBeInstanceOf(ClassifierRunCancelled);
    expect(p.classify).toHaveBeenCalledTimes(1);
  });
});
