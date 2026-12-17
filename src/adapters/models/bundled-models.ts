// Loads a bundled model for the live screen (002 research §4, A-26): the model file from the app's
// own asset map, its labels from the model's metadata (as the native app does), and the TFLite
// runner from 001. Every variant bundles the map; it is generated from assets/models/.
import type { ModelName } from '@facebreak/core';
import { extractLabels } from '@facebreak/core';
import { File } from 'expo-file-system';

import { bundledFileUri } from '../assets/bundled-file';
import type { ModelRunner } from '../tflite/tflite-runner';
import { loadModelRunner } from '../tflite/tflite-runner';

export type ModelAssets = Readonly<Record<string, number>>;

export interface BundledModelDeps {
  readonly assets: () => Promise<ModelAssets>;
  readonly fileUri: (moduleId: number) => Promise<string>;
  readonly readBytes: (uri: string) => Promise<Uint8Array>;
  readonly load: typeof loadModelRunner;
}

const DEVICE: BundledModelDeps = {
  // Imported lazily: the generated map require()s the .tflite files.
  assets: async () => (await import('./bundled-models.generated')).BUNDLED_MODELS,
  fileUri: bundledFileUri,
  readBytes: (uri) => new File(uri).bytes(),
  load: loadModelRunner,
};

/** Loads `name` from the bundled models; rejects when it is not bundled or cannot be read. */
export async function loadBundledModel(name: ModelName, deps: BundledModelDeps = DEVICE): Promise<ModelRunner> {
  const id = (await deps.assets())[name];
  if (id === undefined) throw new Error(`${name}.tflite is not bundled: run npm run assets:fetch before building`);
  const uri = await deps.fileUri(id);
  const labels = extractLabels(await deps.readBytes(uri));
  return deps.load(name, labels, { url: uri });
}
