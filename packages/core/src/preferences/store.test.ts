import { describe, expect, it } from '@jest/globals';

import { MemoryPreferenceStore, SELECTED_CLASSIFIER_KEY } from './store.ts';

describe('MemoryPreferenceStore (contracts/selection-persistence.md)', () => {
  it('returns null for a missing key and the last written value otherwise', async () => {
    const store = new MemoryPreferenceStore();
    await expect(store.read('k')).resolves.toBeNull();
    await store.write('k', 'a');
    await store.write('k', 'b');
    await expect(store.read('k')).resolves.toBe('b');
    expect(store.writes).toEqual([
      { key: 'k', value: 'a' },
      { key: 'k', value: 'b' },
    ]);
  });

  it('can start with values and reject reads or writes', async () => {
    const store = new MemoryPreferenceStore({ k: 'v' });
    await expect(store.read('k')).resolves.toBe('v');
    store.failReads = true;
    await expect(store.read('k')).rejects.toThrow('unreadable');
    store.failWrites = true;
    await expect(store.write('k', 'w')).rejects.toThrow('unwritable');
    store.failReads = false;
    await expect(store.read('k')).resolves.toBe('v');
  });

  it('uses the key selectedClassifier (research A-18)', () => {
    expect(SELECTED_CLASSIFIER_KEY).toBe('selectedClassifier');
  });
});
