import { describe, expect, it } from '@jest/globals';

import { EN } from '../i18n/en.ts';
import { CATALOGUE_002 } from './catalogue.ts';
import { classifierName, DEFAULT_CLASSIFIER_ID, findClassifier } from './definition.ts';

describe('CATALOGUE_002 (data-model.md ClassifierDefinition)', () => {
  it('has exactly one entry, Age', () => {
    expect(CATALOGUE_002.map((c) => c.id)).toEqual(['age']);
  });

  it('defaults to Age', () => {
    expect(DEFAULT_CLASSIFIER_ID).toBe('age');
    expect(findClassifier(CATALOGUE_002, DEFAULT_CLASSIFIER_ID)?.id).toBe('age');
    expect(findClassifier(CATALOGUE_002, 'ancestry')).toBeUndefined();
  });

  it('describes Age: AgeModel5 with the shoulders crop, no top-label limit', () => {
    const age = CATALOGUE_002[0];
    expect(age?.models).toEqual([{ model: 'AgeModel5', cropMode: 'shoulders' }]);
    expect(age?.primaryCropMode).toBe('shoulders');
    expect(age?.nameKey).toBe('classifier.age');
    expect(age?.topLabels).toBeUndefined();
    expect(age && classifierName(age, EN)).toBe('Age');
  });

  it('uses a fixed name when one is given', () => {
    expect(classifierName({ nameKey: 'classifier.age', fixedName: 'Test' }, EN)).toBe('Test');
  });
});
