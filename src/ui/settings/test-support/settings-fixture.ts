// Test support for the Settings screens: a real SettingsController over an in-memory store.
import type { EntitlementStatus, EntitlementStatusSource } from '@facebreak/core';
import { MemoryPreferenceStore, SettingsController } from '@facebreak/core';

export function settingsFixture(stored: Record<string, string> = {}) {
  const store = new MemoryPreferenceStore(stored);
  const settings = new SettingsController(stored, store);
  return { store, settings };
}

export function statusSource(initial: EntitlementStatus): EntitlementStatusSource & { set(status: EntitlementStatus): void } {
  let status = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => status,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      status = next;
      for (const listener of [...listeners]) listener();
    },
  };
}
