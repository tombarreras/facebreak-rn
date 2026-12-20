// Saved preferences (003 contracts/selection-persistence.md § Core, research A-18): a small key-value
// store behind a port, so the selection logic is tested without files.

/** The key of the saved classifier ID. */
export const SELECTED_CLASSIFIER_KEY = 'selectedClassifier';

export interface PreferenceStore {
  /** The saved value, or null when missing; may reject when unreadable. */
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  /** 007 A-8: every stored value, read synchronously before the first frame; {} when unreadable. */
  readAllSync?(): Record<string, string>;
}

/** An in-memory store for tests, which can be told to reject reads or writes. */
export class MemoryPreferenceStore implements PreferenceStore {
  private readonly values = new Map<string, string>();
  failReads = false;
  failWrites = false;
  readonly writes: { key: string; value: string }[] = [];

  constructor(initial: Readonly<Record<string, string>> = {}) {
    for (const [key, value] of Object.entries(initial)) this.values.set(key, value);
  }

  /** 007 A-8: every value at once, synchronously (the file store's start-up read). */
  readAllSync(): Record<string, string> {
    return Object.fromEntries(this.values);
  }

  read(key: string): Promise<string | null> {
    if (this.failReads) return Promise.reject(new Error('unreadable'));
    return Promise.resolve(this.values.get(key) ?? null);
  }

  write(key: string, value: string): Promise<void> {
    this.writes.push({ key, value });
    if (this.failWrites) return Promise.reject(new Error('unwritable'));
    this.values.set(key, value);
    return Promise.resolve();
  }
}
