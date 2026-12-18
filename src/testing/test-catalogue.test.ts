import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CATALOGUE_002, EN, NOTHING_LOCKED, pickerEntries } from '@facebreak/core';

import * as stub from '../testing-stub/test-catalogue';
import { createCatalogueSetup, TEST_CATALOGUE_KIND, TEST_TOP_LABEL } from './test-catalogue';

describe('createCatalogueSetup', () => {
  it('default is the 002 catalogue with nothing locked and no premium entry', () => {
    const setup = createCatalogueSetup('default');
    expect(setup.catalogue).toBe(CATALOGUE_002);
    expect(setup.entitlements).toBe(NOTHING_LOCKED);
    expect(setup.openPremium).toBeUndefined();
  });

  it('test is Age, test-top-label (unlocked) and test-locked (locked), with a premium double', () => {
    const onPremium = jest.fn();
    const setup = createCatalogueSetup('test', onPremium);
    expect(setup.kind).toBe(TEST_CATALOGUE_KIND);
    expect(setup.catalogue.map((c) => c.id)).toEqual(['age', 'test-top-label', 'test-locked']);
    expect(pickerEntries(setup.catalogue, setup.entitlements, 'age', EN).map((e) => [e.id, e.locked])).toEqual([
      ['age', false],
      ['test-top-label', false],
      ['test-locked', true],
    ]);
    setup.openPremium?.();
    setup.openPremium?.();
    expect(onPremium).toHaveBeenCalledTimes(2);
  });

  it('test-top-label shows the top label of the Age model with its percentage', () => {
    expect(TEST_TOP_LABEL.models).toEqual([{ model: 'AgeModel5', cropMode: 'shoulders' }]);
    expect(TEST_TOP_LABEL.display(new Map([['AgeModel5', { '30': 0.2, '42': 0.37 }]]), EN)).toEqual(['42: 37%']);
    expect(TEST_TOP_LABEL.display(new Map(), EN)).toEqual([]);
  });
});

describe('src/testing-stub/test-catalogue.ts', () => {
  it('returns the 002 catalogue, nothing locked and no premium double whatever is asked', () => {
    const setup = stub.createCatalogueSetup('test', () => undefined);
    expect(setup.catalogue).toBe(CATALOGUE_002);
    expect(setup.entitlements).toBe(NOTHING_LOCKED);
    expect(setup.openPremium).toBeUndefined();
  });

  it('does not contain the marker', () => {
    const text = readFileSync(join(__dirname, '..', 'testing-stub', 'test-catalogue.ts'), 'utf8');
    expect(text).not.toContain(['FACEBREAK', 'TEST', 'CATALOGUE'].join('_'));
  });
});
