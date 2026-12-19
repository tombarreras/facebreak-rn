// The production stub of the recording share target (005 FR-028; tasks T018).
import type { ShareSnapshot, ShareTarget } from '@facebreak/core';

import type { ShareComposer } from '../adapters/share/share-composer';
import { attachmentsOf, createShareTestSetup, EMPTY_SHARE_RECORD, RECORDING_SHARE_TARGET_KIND } from './recording-share-target';

describe('recording-share-target stub', () => {
  it('passes the system target and the composer through, records nothing and has no marker', async () => {
    expect(RECORDING_SHARE_TARGET_KIND).not.toMatch(/^FACEBREAK_/);
    const system: ShareTarget = { share: jest.fn(() => Promise.resolve('completed' as const)) };
    const composer: ShareComposer = { compose: jest.fn(() => Promise.resolve('file:///x.jpg')) };
    const setup = createShareTestSetup(['fail'], system);
    expect(setup.target).toBe(system);
    expect(setup.wrapComposer(composer)).toBe(composer);
    expect(setup.recorder).toBeNull();
    setup.noteTap(1);
    await expect(setup.wrapComposer(composer).compose({} as ShareSnapshot, 1)).resolves.toBe('file:///x.jpg');
    expect(EMPTY_SHARE_RECORD.count).toBe(0);
    expect(attachmentsOf({ fileUri: 'a', mimeType: 'image/jpeg', chooserTitle: 't' })).toBe('images=0 texts=0');
  });
});
