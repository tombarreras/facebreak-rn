// The OS preferred language list (008 research §5, FR-008, FR-035): expo-localization's getLocales()
// in OS order, the per-app language first where the platform has one. useDeviceLocaleTags() re-reads
// the list when the app returns to the foreground, so a language change while running takes effect.
import { getLocales, useLocales } from 'expo-localization';
import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

/** The device's preferred language tags, most preferred first; ['en'] when the platform gives none. */
export function preferredLocaleTags(): string[] {
  try {
    const tags = getLocales()
      .map((l) => l.languageTag)
      .filter((t): t is string => typeof t === 'string' && t !== '');
    return tags.length > 0 ? tags : ['en'];
  } catch {
    return ['en'];
  }
}

/** The preferred list as React state: follows expo-localization's change events and re-reads on `active`. */
export function useDeviceLocaleTags(): readonly string[] {
  // Re-render on expo-localization's own change events and when the app returns to the foreground.
  useLocales();
  const [, setForegrounds] = useState(0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setForegrounds((n) => n + 1);
    });
    return () => subscription.remove();
  }, []);
  // The same list keeps the same array, so nothing downstream rebuilds when the language did not change.
  const joined = preferredLocaleTags().join(',');
  return useMemo(() => joined.split(','), [joined]);
}
