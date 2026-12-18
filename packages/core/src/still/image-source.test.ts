import { describe, expect, it } from '@jest/globals';

import type { ImageRequest } from './image-source.ts';
import { imageRequest, ImageScriptError, parseImageScript } from './image-source.ts';

describe('parseImageScript', () => {
  it('parses fixtures, cancel and error steps', () => {
    expect(parseImageScript('age/pipeline-01,cancel,error')).toEqual([{ type: 'fixture', fixtureId: 'age/pipeline-01' }, { type: 'cancel' }, { type: 'error' }]);
  });

  it('trims whitespace', () => {
    expect(parseImageScript('  still/exif-6 , cancel ')).toEqual([{ type: 'fixture', fixtureId: 'still/exif-6' }, { type: 'cancel' }]);
  });

  it.each([
    ['a,,b', 2],
    ['', 1],
    ['a,b,', 3],
  ])('%p: an empty item throws naming its position', (text, position) => {
    let error: unknown;
    try {
      parseImageScript(text);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ImageScriptError);
    expect((error as ImageScriptError).position).toBe(position);
    expect((error as Error).message).toContain(`item ${position}`);
  });
});

describe('ImageRequest', () => {
  it('never asks for a library write (FR-003)', () => {
    expect(imageRequest('camera')).toEqual({ kind: 'camera', saveToLibrary: false });
    const ok: ImageRequest = { kind: 'library', saveToLibrary: false };
    // @ts-expect-error saveToLibrary is the literal false
    const bad: ImageRequest = { kind: 'library', saveToLibrary: true };
    expect([ok.saveToLibrary, bad.kind]).toEqual([false, 'library']);
  });
});
