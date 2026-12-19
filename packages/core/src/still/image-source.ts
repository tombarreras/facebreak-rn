// The image source port (contracts/image-source.md; data-model.md § Image source; FR-001 to
// FR-005, FR-020). One way in for the system photo picker, the system capture UI and test fixtures.

export type ImageSourceKind = 'library' | 'camera';

export interface ImageRequest {
  readonly kind: ImageSourceKind;
  /** Literal false: no code path can ask for a photo-library write (FR-003, SC-006). */
  readonly saveToLibrary: false;
}

export type ImageOrigin = 'library' | 'camera' | 'fixture';

export type ImageSourceResult =
  | { readonly type: 'image'; readonly uri: string; readonly origin: ImageOrigin }
  | { readonly type: 'cancel' }
  | { readonly type: 'error'; readonly reason: 'unavailable' | 'permission' | 'failed'; readonly message: string };

export interface ImageSource {
  /** Never rejects: failures are `{ type: 'error' }`. */
  acquire(request: ImageRequest): Promise<ImageSourceResult>;
}

/** A request for a kind: never a library write. */
export function imageRequest(kind: ImageSourceKind): ImageRequest {
  return { kind, saveToLibrary: false };
}

/** One step of a test script (`stillLibrary`, `stillCapture`). */
export type ImageScriptStep = { readonly type: 'fixture'; readonly fixtureId: string } | { readonly type: 'cancel' } | { readonly type: 'error' };

export class ImageScriptError extends Error {
  /** 1-based position of the bad item. */
  readonly position: number;
  constructor(position: number, message: string) {
    super(message);
    this.name = 'ImageScriptError';
    this.position = position;
  }
}

/** "age/pipeline-01,cancel,error" → steps. An empty item throws an ImageScriptError naming its position. */
export function parseImageScript(text: string): ImageScriptStep[] {
  return text.split(',').map((raw, index) => {
    const item = raw.trim();
    if (item === '') throw new ImageScriptError(index + 1, `item ${index + 1} is empty (got "${text}")`);
    if (item === 'cancel') return { type: 'cancel' };
    if (item === 'error') return { type: 'error' };
    return { type: 'fixture', fixtureId: item };
  });
}
