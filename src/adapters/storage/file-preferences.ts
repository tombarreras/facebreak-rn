// The saved preferences on the device (003 contracts/selection-persistence.md § Adapter): one
// `preferences.json` in the app's document directory, `{"version":1,"values":{…}}`. Reads that fail
// or find a bad file give null (FR-034); writes are read-modify-write, serialized through one promise
// chain so they never interleave. Nothing leaves the device.
import type { PreferenceStore } from '@facebreak/core';
import { File, Paths } from 'expo-file-system';

export const PREFERENCES_FILE_NAME = 'preferences.json';
export const PREFERENCES_VERSION = 1;

type Values = Record<string, string>;

function parse(text: string): Values | null {
  try {
    const data = JSON.parse(text) as unknown;
    if (typeof data !== 'object' || data === null) return null;
    const { version, values } = data as { version?: unknown; values?: unknown };
    if (version !== PREFERENCES_VERSION || typeof values !== 'object' || values === null || Array.isArray(values)) return null;
    const out: Values = {};
    for (const [key, value] of Object.entries(values)) if (typeof value === 'string') out[key] = value;
    return out;
  } catch {
    return null;
  }
}

export class FilePreferenceStore implements PreferenceStore {
  private chain: Promise<unknown> = Promise.resolve();
  private readonly file: () => File;

  constructor(file: () => File = () => new File(Paths.document, PREFERENCES_FILE_NAME)) {
    this.file = file;
  }

  private async load(): Promise<Values | null> {
    const file = this.file();
    if (!file.exists) return null;
    return parse(await file.text());
  }

  /**
   * 007 A-8: the whole file, read synchronously at start-up so the first frame already uses the
   * stored settings. Missing or invalid file → {}. Never throws.
   */
  readAllSync(): Record<string, string> {
    try {
      const file = this.file();
      if (!file.exists) return {};
      return parse(file.textSync()) ?? {};
    } catch {
      return {};
    }
  }

  async read(key: string): Promise<string | null> {
    // Reads wait for queued writes, so a read after a write sees it.
    await this.chain.catch(() => undefined);
    try {
      return (await this.load())?.[key] ?? null;
    } catch {
      return null;
    }
  }

  write(key: string, value: string): Promise<void> {
    const next = this.chain
      .catch(() => undefined)
      .then(async () => {
        let values: Values = {};
        try {
          values = (await this.load()) ?? {};
        } catch {
          values = {};
        }
        values[key] = value;
        const file = this.file();
        if (!file.exists) file.create();
        await file.write(JSON.stringify({ version: PREFERENCES_VERSION, values }));
      });
    this.chain = next;
    return next;
  }
}
