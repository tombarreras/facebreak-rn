import { describe, expect, it } from '@jest/globals';

import { EN } from '../i18n/en.ts';
import { AGE } from './age.ts';
import { CATALOGUE } from './catalogue.ts';
import { classifierName, DEFAULT_CLASSIFIER_ID, findClassifier } from './definition.ts';
import type { ClassifierDefinition } from './definition.ts';
import { ctx } from './rules/test-context.ts';

describe('ClassifierDefinition (contracts/classifiers.md § Catalogue)', () => {
  it('defaults to Age', () => {
    expect(DEFAULT_CLASSIFIER_ID).toBe('age');
    expect(findClassifier(CATALOGUE, DEFAULT_CLASSIFIER_ID)?.id).toBe('age');
    expect(findClassifier(CATALOGUE, 'nope')).toBeUndefined();
  });

  it('carries tier and gendered, and display takes a DisplayContext', () => {
    const age: ClassifierDefinition = AGE;
    expect(age.tier).toBe('free');
    expect(age.gendered).toBe(false);
    expect(age.models).toEqual([{ model: 'AgeModel5', cropMode: 'shoulders' }]);
    expect(age.primaryCropMode).toBe('shoulders');
    expect(age.topLabels).toBeUndefined();
    expect(age.display(new Map([['AgeModel5', { '30': 0.9 }]]), ctx('es'))).toEqual(['Edad aparente: 30']);
  });

  it('names classifiers from their keys, or a fixed name', () => {
    expect(CATALOGUE.map((c) => classifierName(c, EN))).toEqual([
      'Ancestry',
      'Age',
      'Character',
      'Character Flaws',
      'Emotions',
      'Eye Color',
      'Face Shape',
      'Gender',
      'Hair Color',
      'Hair Style',
      'Physical Features',
    ]);
    expect(classifierName({ nameKey: 'classifier.age', fixedName: 'Test' }, EN)).toBe('Test');
  });
});
