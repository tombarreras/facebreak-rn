// The core's built-in label order for every model (MODEL_LABELS, used by every display rule to build
// score vectors and break ties, FR-010) matches the labels recorded for the shipped models.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { AGE_MODEL5_LABELS, MODEL_LABELS, MODEL_NAMES } from '@facebreak/core';

const lock = JSON.parse(readFileSync(join(resolve(__dirname, '..', '..'), 'golden', 'models.lock.json'), 'utf8')) as {
  models: { name: string; labels: string[] }[];
};

describe('MODEL_LABELS', () => {
  it('equals the AgeModel5 labels in golden/models.lock.json, in order', () => {
    expect(AGE_MODEL5_LABELS).toEqual(lock.models.find((m) => m.name === 'AgeModel5')?.labels);
  });

  it.each(MODEL_NAMES.map((m) => [m]))('%s equals its labels in golden/models.lock.json, in order', (model) => {
    expect(MODEL_LABELS[model]).toEqual(lock.models.find((m) => m.name === model)?.labels);
  });
});
