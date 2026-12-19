// The system share sheet (005 research §1; FR-019, FR-020): expo-sharing with the file, its type and
// the Android chooser title. No other option is ever passed, so no text, subject or URL is attached.
import type { ShareRequest, ShareTarget } from '@facebreak/core';
import { SHARE_UTI } from '@facebreak/core';
import * as Sharing from 'expo-sharing';

export const systemShareTarget: ShareTarget = {
  async share({ fileUri, mimeType, chooserTitle }: ShareRequest) {
    await Sharing.shareAsync(fileUri, { mimeType, UTI: SHARE_UTI, dialogTitle: chooserTitle });
    // expo-sharing resolves once the sheet closes, whatever the user did (A-14).
    return 'completed';
  },
};
