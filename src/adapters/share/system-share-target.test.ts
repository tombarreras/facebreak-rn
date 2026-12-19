// The system share target (005 research §1; FR-019, FR-020; tasks T016) with the expo-sharing mock.
import { SHARE_MIME_TYPE } from '@facebreak/core';
import * as Sharing from 'expo-sharing';

import { systemShareTarget } from './system-share-target';

const shareAsync = jest.mocked(Sharing.shareAsync);

describe('systemShareTarget', () => {
  beforeEach(() => shareAsync.mockReset());

  it('calls shareAsync with the file and exactly mimeType, UTI and dialogTitle', async () => {
    shareAsync.mockResolvedValue(undefined);
    await expect(systemShareTarget.share({ fileUri: 'file:///cache/share/1.jpg', mimeType: SHARE_MIME_TYPE, chooserTitle: 'Send to…' })).resolves.toBe('completed');
    expect(shareAsync).toHaveBeenCalledTimes(1);
    expect(shareAsync).toHaveBeenCalledWith('file:///cache/share/1.jpg', { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Send to…' });
    expect(Object.keys(shareAsync.mock.calls[0]?.[1] ?? {}).sort()).toEqual(['UTI', 'dialogTitle', 'mimeType']);
  });

  it('ignores anything else on the request', async () => {
    shareAsync.mockResolvedValue(undefined);
    const request = { fileUri: 'file:///cache/share/1.jpg', mimeType: SHARE_MIME_TYPE, chooserTitle: 'x', message: 'hi', url: 'https://x' } as const;
    await systemShareTarget.share(request);
    expect(shareAsync.mock.calls[0]?.[1]).toEqual({ mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'x' });
  });

  it('rejects when shareAsync rejects', async () => {
    shareAsync.mockRejectedValue(new Error('no activity'));
    await expect(systemShareTarget.share({ fileUri: 'file:///cache/share/1.jpg', mimeType: SHARE_MIME_TYPE, chooserTitle: 'x' })).rejects.toThrow('no activity');
  });
});
