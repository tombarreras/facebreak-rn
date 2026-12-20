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
    expect(calls).toEqual(['allowRTL(false)', 'forceRTL(false)', 'reload']);
  });

  it('does not reload when the guard cannot be stored: sets the flags for the next start and reports deferred', async () => {
    const { d, calls } = deps(false);
    const failing: LayoutDirectionDeps = { ...d, store: { ...d.store, write: () => Promise.reject(new Error('disk full')) } };
    await expect(ensureLayoutDirection('rtl', failing)).resolves.toBe('deferred');
    expect(calls.slice(0, 2)).toEqual(['allowRTL(true)', 'forceRTL(true)']);
    expect(calls).not.toContain('reload');
    expect(calls[2]).toMatch(/^log: could not store the layout direction guard/);
  });

  it('rejects when the reload itself fails, after storing the guard (the provider renders anyway)', async () => {
    const { d, values } = deps(false);
    await expect(ensureLayoutDirection('rtl', { ...d, reload: () => Promise.reject(new Error('no reload')) })).rejects.toThrow('no reload');
    expect(values[LAYOUT_DIRECTION_GUARD_KEY]).toBe('rtl');
  });
});

/**
 * React Native's Android I18nUtil (applicationHasRtlSupport = app.config supportsRTL): isRTL is
 * `forced || (allowed && device language is RTL)`, and both flags persist across a reload.
 */
function androidI18n(deviceRTL: boolean, initial: { allowed: boolean; forced: boolean }) {
  const flags = { ...initial };
  let running = flags.forced || (flags.allowed && deviceRTL);
  const values: Record<string, string> = {};
  let reloads = 0;
  const d: LayoutDirectionDeps = {
    isRTL: () => running,
    allowRTL: (allow) => (flags.allowed = allow),
    forceRTL: (force) => (flags.forced = force),
    reload: () => {
      reloads += 1;
      running = flags.forced || (flags.allowed && deviceRTL);
      return Promise.resolve();
    },
    store: {
      write: (key, value) => {
        values[key] = value;
        return Promise.resolve();
      },
      readAllSync: () => ({ ...values }),
    },
    log: () => undefined,
  };
  return { d, reloads: () => reloads };
}

describe('ensureLayoutDirection against the Android I18nUtil rule (FR-016)', () => {
  it('lays an English app out left-to-right on an RTL device language that is not shipped (ps-AF), with one reload', async () => {
    // expo-localization applies supportsRTL's default (allowRTL(true)) on the first start.
    const android = androidI18n(true, { allowed: true, forced: false });
    expect(android.d.isRTL()).toBe(true);
    await expect(ensureLayoutDirection('ltr', android.d)).resolves.toBe('reloading');
    expect(android.d.isRTL()).toBe(false);
    expect(checkLayoutDirection('ltr', android.d)).toBe('ok');
    await expect(ensureLayoutDirection('ltr', android.d)).resolves.toBe('ok');
    expect(android.reloads()).toBe(1);
  });

  it('switches back and forth between an RTL and an LTR app language with one reload each', async () => {
    const android = androidI18n(true, { allowed: true, forced: false });
    await ensureLayoutDirection('ltr', android.d);
    await expect(ensureLayoutDirection('rtl', android.d)).resolves.toBe('reloading');
    expect(android.d.isRTL()).toBe(true);
    await expect(ensureLayoutDirection('ltr', android.d)).resolves.toBe('reloading');
    expect(android.d.isRTL()).toBe(false);
    expect(android.reloads()).toBe(3);
  });

  it('lays an Arabic app out right-to-left on an LTR device language', async () => {
    const android = androidI18n(false, { allowed: true, forced: false });
    await expect(ensureLayoutDirection('rtl', android.d)).resolves.toBe('reloading');
    expect(android.d.isRTL()).toBe(true);
  });
});
