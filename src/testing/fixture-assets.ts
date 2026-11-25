// Loads the PNG bytes of fixture frames bundled into the test and development builds.
// Test-only: lives under src/testing/, which production builds never contain.
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

import { FIXTURE_ASSETS } from './fixtures.generated';

/** The fixture IDs bundled into this build. */
export function bundledFixtureIds(): string[] {
  return Object.keys(FIXTURE_ASSETS).sort();
}

/** Reads one bundled asset (by module ID) as bytes, with the local file URI it was read from. */
export async function readAssetWithUri(moduleId: number): Promise<{ bytes: Uint8Array; uri: string }> {
  const asset = Asset.fromModule(moduleId);
  await asset.downloadAsync();
  const uri = asset.localUri ?? asset.uri;
  return { bytes: await new File(uri).bytes(), uri };
}

/** Reads one bundled asset (by module ID) as bytes. */
export async function readAssetBytes(moduleId: number): Promise<Uint8Array> {
  return (await readAssetWithUri(moduleId)).bytes;
}

/**
 * The PNG bytes of every frame of `fixtureId`, in frame order, or undefined when the fixture is
 * not bundled into this build.
 */
export async function loadFixtureFrames(fixtureId: string): Promise<Uint8Array[] | undefined> {
  const modules = FIXTURE_ASSETS[fixtureId];
  if (!modules) return undefined;
  const frames: Uint8Array[] = [];
  for (const moduleId of modules) frames.push(await readAssetBytes(moduleId));
  return frames;
}
