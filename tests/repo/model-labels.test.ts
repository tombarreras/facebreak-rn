// The core's built-in AgeModel5 label order (used by the live Age display rule, 002 research A-8)
// matches the labels recorded for the shipped model.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { AGE_MODEL5_LABELS } from '@facebreak/core';

const lock = JSON.parse(readFileSync(join(resolve(__dirname, '..', '..'), 'golden', 'models.lock.json'), 'utf8')) as {
  models: { name: string; labels: string[] }[];
};

describe('AGE_MODEL5_LABELS', () => {
  it('equals the AgeModel5 labels in golden/models.lock.json, in order', () => {
    expect(AGE_MODEL5_LABELS).toEqual(lock.models.find((m) => m.name === 'AgeModel5')?.labels);
  });
});
