// The scripted image source (004 contracts/image-source.md § Test adapter; FR-020; research §11).
// Test-only: production builds replace this module with src/testing-stub/scripted-image-source.ts,
// which always uses the real picker. Each Gallery or Take Picture request takes the next step of the
// launch-argument script: a fixture is copied from the bundle into the picker's cache folder, as a
// picker would, so the real prepareImage path (orientation, corrupt files, 50 MP) runs in every flow.
import type { ImageRequest, ImageScriptStep, ImageSource, ImageSourceKind, ImageSourceResult } from '@facebreak/core';
import { parseImageScript, PICKER_CACHE_DIR } from '@facebreak/core';
import { Directory, File, Paths } from 'expo-file-system';

import { bundledFileUri } from '../adapters/assets/bundled-file';
import { FIXTURE_ASSETS, FIXTURE_INLINE } from './fixtures.generated';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const SCRIPTED_IMAGE_SOURCE_KIND = 'FACEBREAK_SCRIPTED_IMAGE_SOURCE';

export interface ScriptOptions {
  /** `stillLibrary`: steps for Gallery requests. */
  readonly library?: string;
  /** `stillCapture`: steps for Take Picture requests. */
  readonly capture?: string;
}

export interface CountedImageSource extends ImageSource {
  readonly kind: string;
  /** Requests per kind, for the still diagnostics. */
  readonly requests: Readonly<Record<ImageSourceKind, number>>;
  /**
   * Requests that reached the source asking for a photo-library write (`saveToLibrary` other than
   * the literal false). Counted at runtime, so a cast or a request built outside the core shows (SC-006).
   */
  readonly libraryWrites: number;
  /** Scripted fixture steps whose fixture is not bundled in this build (private fixtures; still-large). */
  readonly missingFixtures: number;
}

/** True when a request, whatever its static type says, asks for a library write. */
function asksForLibraryWrite(request: ImageRequest): boolean {
  return (request as { readonly saveToLibrary?: unknown }).saveToLibrary !== false;
}

function isFixtureBundled(fixtureId: string): boolean {
  return FIXTURE_INLINE[fixtureId] !== undefined || FIXTURE_ASSETS[fixtureId]?.[0] !== undefined;
}

function extensionOf(uri: string): string {
  const match = /\.([A-Za-z0-9]+)(?:[?#].*)?$/.exec(uri.split('/').pop() ?? '');
  return match?.[1]?.toLowerCase() ?? 'jpg';
}

function pickerTarget(n: number, extension: string): File {
  const dir = new Directory(Paths.cache, PICKER_CACHE_DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = new File(Paths.cache, PICKER_CACHE_DIR, `scripted-${n}.${extension}`);
  if (target.exists) target.delete();
  return target;
}

const fromBase64 = (base64: string): Uint8Array => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/**
 * Copies the fixture's first file into Paths.cache/ImagePicker/scripted-<n>.<ext>, as the picker
 * leaves a picked photo there. An inline fixture (still/corrupt) is written from its bytes.
 */
async function copyFixture(fixtureId: string, n: number): Promise<ImageSourceResult> {
  const inline = FIXTURE_INLINE[fixtureId];
  const moduleId = FIXTURE_ASSETS[fixtureId]?.[0];
  if (inline === undefined && moduleId === undefined) return { type: 'error', reason: 'failed', message: `fixture ${fixtureId} is not bundled in this build` };
  try {
    if (inline !== undefined) {
      const target = pickerTarget(n, inline.extension);
      await target.write(fromBase64(inline.base64));
      return { type: 'image', uri: target.uri, origin: 'fixture' };
    }
    const sourceUri = await bundledFileUri(moduleId as number);
    const target = pickerTarget(n, extensionOf(sourceUri));
    await new File(sourceUri).copy(target);
    return { type: 'image', uri: target.uri, origin: 'fixture' };
  } catch (error) {
    return { type: 'error', reason: 'failed', message: `fixture ${fixtureId}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** With no script for a kind, its requests go to `real`. */
export function createImageSource(options: ScriptOptions, real: ImageSource): CountedImageSource {
  const scripts: Partial<Record<ImageSourceKind, ImageScriptStep[]>> = {};
  if (options.library !== undefined) scripts.library = parseImageScript(options.library);
  if (options.capture !== undefined) scripts.camera = parseImageScript(options.capture);
  const requests: Record<ImageSourceKind, number> = { library: 0, camera: 0 };
  let copies = 0;
  let libraryWrites = 0;
  let missingFixtures = 0;
  return {
    kind: SCRIPTED_IMAGE_SOURCE_KIND,
    requests,
    get libraryWrites() {
      return libraryWrites;
    },
    get missingFixtures() {
      return missingFixtures;
    },
    async acquire(request: ImageRequest): Promise<ImageSourceResult> {
      requests[request.kind] += 1;
      if (asksForLibraryWrite(request)) libraryWrites += 1;
      const script = scripts[request.kind];
      if (script === undefined) return real.acquire(request);
      const step = script.shift();
      if (step === undefined || step.type === 'cancel') return { type: 'cancel' };
      if (step.type === 'error') return { type: 'error', reason: 'failed', message: 'scripted error' };
      if (!isFixtureBundled(step.fixtureId)) missingFixtures += 1;
      copies += 1;
      return copyFixture(step.fixtureId, copies);
    },
  };
}
