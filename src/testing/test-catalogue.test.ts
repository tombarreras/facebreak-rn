import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { EntitlementStatus } from '@facebreak/core';
import { CATALOGUE, EN, messagesFor, pickerEntries } from '@facebreak/core';

import * as stub from '../testing-stub/test-catalogue';
import { createCatalogueSetup, TEST_CATALOGUE_KIND, TEST_LOCKED, TEST_TOP_LABEL } from './test-catalogue';

const premiumIds = (setup: { catalogue: typeof CATALOGUE; entitlements: Parameters<typeof pickerEntries>[1] }) =>
  pickerEntries(setup.catalogue, setup.entitlements, 'age', EN)
    .filter((e) => e.locked)
    .map((e) => e.id);

const source = (status: EntitlementStatus) => ({ get: () => status, subscribe: () => () => undefined });

describe('createCatalogueSetup', () => {
  it('default is the 11-classifier catalogue with the premium tier locked for free users and the premium double (T038, A-7)', () => {
    const onPremium = jest.fn();
    const setup = createCatalogueSetup('default', onPremium);
    expect(setup.kind).toBe('default');
    expect(setup.catalogue).toBe(CATALOGUE);
    expect(setup.catalogue).toHaveLength(11);
    expect(premiumIds(setup)).toEqual(['ancestry', 'character-flaws']);
    setup.openPremium?.();
    expect(onPremium).toHaveBeenCalledTimes(1);
  });

  it('default follows an injected entitlement status', () => {
    expect(premiumIds(createCatalogueSetup('default', undefined, source('premium')))).toEqual([]);
    expect(premiumIds(createCatalogueSetup('default', undefined, source('pending')))).toEqual(['ancestry', 'character-flaws']);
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

  it('the test classifiers carry tier and gendered (T011)', () => {
    expect([TEST_TOP_LABEL.tier, TEST_TOP_LABEL.gendered]).toEqual(['free', false]);
    expect([TEST_LOCKED.tier, TEST_LOCKED.gendered]).toEqual(['premium', false]);
  });

  it('test-top-label shows the top label of the Age model with its percentage in the display locale', () => {
    const ctx = { messages: EN, locale: 'en' as const, form: 'masculine' as const };
    expect(TEST_TOP_LABEL.models).toEqual([{ model: 'AgeModel5', cropMode: 'shoulders' }]);
    expect(TEST_TOP_LABEL.display(new Map([['AgeModel5', { '30': 0.2, '42': 0.37 }]]), ctx)).toEqual(['42: 37%']);
    expect(TEST_TOP_LABEL.display(new Map([['AgeModel5', { '42': 0.37 }]]), { ...ctx, messages: messagesFor('es'), locale: 'es' })).toEqual(['42: 37 %']);
    expect(TEST_TOP_LABEL.display(new Map(), ctx)).toEqual([]);
  });
});

describe('src/testing-stub/test-catalogue.ts', () => {
  // 006 contracts/premium-ui.md § Wiring (tasks T048): the stub used to ignore the status source and
  // return no entry point (003 A-7). That spec behaviour changed: keeping it would lock paying users
  // out in production, so the stub now follows the passed source and returns the real entry point.
  it('returns the production catalogue whatever is asked, locked by the passed status source (006)', () => {
    expect(stub.createCatalogueSetup('test').catalogue).toBe(CATALOGUE);
    expect(premiumIds(stub.createCatalogueSetup('test'))).toEqual(['ancestry', 'character-flaws']);
    expect(premiumIds(stub.createCatalogueSetup('test', undefined, source('free')))).toEqual(['ancestry', 'character-flaws']);
    expect(premiumIds(stub.createCatalogueSetup('test', undefined, source('pending')))).toEqual(['ancestry', 'character-flaws']);
    expect(premiumIds(stub.createCatalogueSetup('test', undefined, source('premium')))).toEqual([]);
  });

  it('returns the real premium entry point it is given (006)', () => {
    const openPremium = jest.fn();
    const setup = stub.createCatalogueSetup('default', openPremium, source('free'));
    setup.openPremium?.('ancestry');
    expect(openPremium).toHaveBeenCalledWith('ancestry');
    expect(stub.createCatalogueSetup('default').openPremium).toBeUndefined();
  });

  it('does not contain the marker', () => {
    const text = readFileSync(join(__dirname, '..', 'testing-stub', 'test-catalogue.ts'), 'utf8');
    expect(text).not.toContain(['FACEBREAK', 'TEST', 'CATALOGUE'].join('_'));
  });
});
