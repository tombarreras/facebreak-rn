// The localization of the screen being rendered (008 contracts/platform-and-ui.md): what
// LocalizationProvider resolved; English when no provider is mounted (component tests).
import type { Localization } from '@facebreak/core';
import { localizationFor } from '@facebreak/core';
import { createContext, useContext } from 'react';

const ENGLISH = localizationFor('en');

export const LocalizationContext = createContext<Localization>(ENGLISH);

export function useLocalization(): Localization {
  return useContext(LocalizationContext);
}
