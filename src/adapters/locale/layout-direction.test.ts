import { MemoryPreferenceStore } from '@facebreak/core';

import type { LayoutDirectionDeps } from './layout-direction';
import { checkLayoutDirection, ensureLayoutDirection, LAYOUT_DIRECTION_GUARD_KEY } from './layout-direction';

function deps(isRTL: boolean, stored: Record<string, string> = {}) {
  const store = new MemoryPreferenceStore(stored);
  const values = { ...stored };
  const calls: string[] = [];
  const d: LayoutDirectionDeps = {
    isRTL: () => isRTL,
    allowRTL: (allow) => calls.push(`allowRTL(${String(allow)})`),
    forceRTL: (force) => calls.push(`forceRTL(${String(force)})`),
    reload: () => {
      calls.push('reload');
      return Promise.resolve();
    },
    store: {
      write: async (key, value) => {
        values[key] = value;
        await store.write(key, value);
      },
      readAllSync: () => ({ ...values }),
    },
    log: (message) => calls.push(`log: ${message}`),
  };
  return { d, calls, values };
}

describe('ensureLayoutDirection (008 research §7, A-12)', () => {
  it('returns ok when the running layout matches', async () => {
    const { d, calls } = deps(true);
    await expect(ensureLayoutDirection('rtl', d)).resolves.toBe('ok');
    expect(calls).toEqual([]);
    expect(checkLayoutDirection('ltr', deps(false).d)).toBe('ok');
  });

  it('records the guard, forces the direction and reloads once', async () => {
    const { d, calls, values } = deps(false);
    expect(checkLayoutDirection('rtl', d)).toBe('needs-reload');
    await expect(ensureLayoutDirection('rtl', d)).resolves.toBe('reloading');
    expect(values[LAYOUT_DIRECTION_GUARD_KEY]).toBe('rtl');
    expect(calls).toEqual(['allowRTL(true)', 'forceRTL(true)', 'reload']);
  });

  it('never reloads twice for the same target: a second attempt is a logged mismatch', async () => {
    const { d, calls } = deps(false, { [LAYOUT_DIRECTION_GUARD_KEY]: 'rtl' });
    expect(checkLayoutDirection('rtl', d)).toBe('mismatch');
    await expect(ensureLayoutDirection('rtl', d)).resolves.toBe('mismatch');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(/^log: layout direction is ltr after a reload for rtl/);
  });

  it('reloads back to ltr when the guard was for rtl', async () => {
    const { d, calls } = deps(true, { [LAYOUT_DIRECTION_GUARD_KEY]: 'rtl' });
    await expect(ensureLayoutDirection('ltr', d)).resolves.toBe('reloading');
    expect(calls).toEqual(['allowRTL(true)', 'forceRTL(false)', 'reload']);
  });
});
