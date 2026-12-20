// The bundled licence list (007 FR-050): src/licenses/licenses.generated.json, written by
// scripts/licenses/generate.ts (js-only by `prepare`, the platform's list by the native builds before
// the bundle step). Required rather than imported so TypeScript does not infer a type for ~1 MB of JSON.
import type { LicenceEntry, LicenceList } from '@facebreak/core';

 
const GENERATED = require('./licenses.generated.json') as LicenceList;

export function bundledLicenceList(): LicenceList {
  return GENERATED;
}

export function findLicence(list: LicenceList, id: string): LicenceEntry | undefined {
  return list.entries.find((entry) => entry.id === id);
}
