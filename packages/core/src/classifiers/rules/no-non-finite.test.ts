// FR-023 property: every rule gives at least one line, and no line contains NaN, ∞, Infinity or the
// replacement character, for random, all-zero and one-hot vectors, in en and es with both forms.
import { describe, expect, it } from '@jest/globals';

import { MODEL_LABELS } from '../../models/labels.ts';
import type { ModelName } from '../../models/model-names.ts';
import { CATALOGUE } from '../catalogue.ts';
import type { Scores } from '../definition.ts';
import { ctx } from './test-context.ts';

/** mulberry32: a small deterministic PRNG. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scores(model: ModelName, kind: number, random: () => number): Scores {
  const labels = MODEL_LABELS[model];
  const hot = Math.floor(random() * labels.length);
  const raw = labels.map((_, i) => {
    if (kind === 0) return 0;
    if (kind === 1) return i === hot ? 1 : 0;
    // Mix of softmax-like and sparse vectors, with exact zeros and ties.
    const r = random();
    if (kind === 2) return r < 0.3 ? 0 : r;
    return Math.round(r * 4) / 4;
  });
  const sum = raw.reduce((a, b) => a + b, 0);
  const normalize = kind >= 2 && random() < 0.7 && sum > 0;
  return Object.fromEntries(labels.map((label, i) => [label, Math.fround(normalize ? (raw[i] ?? 0) / sum : (raw[i] ?? 0))]));
}

const CONTEXTS = [ctx('en'), ctx('es', 'masculine'), ctx('es', 'feminine')];
const BAD = /NaN|∞|Infinity|�/;

describe('no rule renders an empty, NaN or infinite result (FR-023)', () => {
  it.each(CATALOGUE.map((c) => [c.id, c] as const))('%s', (_id, classifier) => {
    const random = prng(0x5eed ^ classifier.id.length);
    for (let n = 0; n < 500; n++) {
      const averaged = new Map<ModelName, Scores>();
      for (const { model } of classifier.models) {
        let s = scores(model, n % 4, random);
        if (classifier.topLabels !== undefined) {
          const top = Object.entries(s)
            .map(([label, score], index) => ({ label, score, index }))
            .sort((a, b) => b.score - a.score || a.index - b.index)
            .slice(0, classifier.topLabels);
          s = Object.fromEntries(top.map((e) => [e.label, e.score]));
        }
        averaged.set(model, s);
      }
      for (const c of CONTEXTS) {
        const lines = classifier.display(averaged, c);
        expect(lines.length).toBeGreaterThan(0);
        for (const line of lines) if (BAD.test(line)) throw new Error(`${classifier.id} rendered "${line}" for ${JSON.stringify([...averaged])}`);
      }
    }
  });
});
