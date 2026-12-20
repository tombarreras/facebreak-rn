// The stored settings as 002's SettingsSource (data-model.md § SettingsController). Built once from a
// snapshot of preferences.json read before the first frame (A-8); a change updates memory, notifies
// subscribers synchronously and is written in the background. Choosing the current value is not a
// change (A-10); a failed write keeps the new value for the session (A-8).
import type { LiveSettings, SettingsSource } from '../live/settings.ts';
import { loadSettings, isValidSetting, serializeSetting, toLiveSettings } from './convert.ts';
import type { SettingName, SettingsValues } from './definitions.ts';
import { SETTING_DEFINITIONS } from './definitions.ts';

export interface PreferenceWriter {
  write(key: string, value: string): Promise<void>;
}

export class SettingsController implements SettingsSource {
  private current: SettingsValues;
  private live: LiveSettings | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly writer: PreferenceWriter;

  constructor(snapshot: Readonly<Record<string, string>>, writer: PreferenceWriter) {
    this.writer = writer;
    this.current = loadSettings(snapshot);
  }

  values(): SettingsValues {
    return this.current;
  }

  /** The converted view, cached until a change. */
  get(): LiveSettings {
    this.live ??= toLiveSettings(this.current);
    return this.live;
  }

  set<K extends SettingName>(name: K, value: SettingsValues[K]): void {
    if (!isValidSetting(name, value)) throw new RangeError(`Invalid value for ${name}`);
    if (this.current[name] === value) return;
    this.current = { ...this.current, [name]: value };
    this.live = null;
    for (const listener of [...this.listeners]) listener();
    try {
      this.writer.write(SETTING_DEFINITIONS[name].key, serializeSetting(name, value)).catch(() => undefined);
    } catch {
      // A writer that throws synchronously is treated like a failed write (A-8).
    }
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}
