// English strings: the app's own (002 contracts/live-screen.md § Strings, reviewed under "Delegated
// reviews" in specs/002-live-camera-classification/research.md; 003 FR-003, FR-029, FR-030) and the
// display strings imported from the native app (en-results.ts). 008 translates them.
import { EN_RESULTS } from './en-results.ts';
import type { AppMessageKey, MessageTable } from './messages.ts';
import { createMessages } from './messages.ts';

const APP_EN: Readonly<Record<AppMessageKey, string>> = {
  'live.noFace': 'No face detected',
  'permission.explain.title': 'Camera access',
  'permission.explain.body':
    'FaceBreak uses your camera to analyse faces live. The analysis happens on this device: images are never uploaded or stored.',
  'permission.explain.continue': 'Continue',
  'permission.denied.body': "Camera access is off, so live analysis can't run.",
  'permission.denied.gallery': 'You can still analyse photos from your gallery.',
  'permission.denied.askAgain': 'Ask again',
  'permission.blocked.body':
    "Camera access is off, so live analysis can't run. To turn it on, allow camera access for FaceBreak in Settings.",
  'permission.blocked.openSettings': 'Open settings',
  'camera.none': 'No camera detected',
  'camera.unavailable': 'Camera unavailable',
  'analysis.unavailable': 'Analysis unavailable',
  'common.tryAgain': 'Try again',
  'picker.label': 'Classifier',
  'picker.premium': 'premium',
  'picker.hint': 'Opens the list of classifiers',
  'lens.switch': 'Switch camera',
  'lens.front': 'Front camera',
  'lens.back': 'Back camera',
  'framing.entertainment': 'Just for fun! FaceBreak is astonishingly confident and not remotely scientific.',
  'framing.ancestry': 'A guess from a face, not a DNA test.',
  // 004 contracts/still-screen.md § Strings (reviewed under "Delegated reviews" in 004 research.md).
  'still.noFace': 'No face found. Try zooming in, or choose another photo.',
  'still.openFailed': "Couldn't open this image.",
  'still.loading': 'Opening photo…',
  'still.cancel': 'Cancel',
  'still.permission.close': 'Close',
  'common.ok': 'OK',
  'bar.live': 'Live camera',
  'bar.gallery': 'Choose a photo',
  'bar.takePicture': 'Take a picture',
  // 005 contracts/share-ui.md § Strings (reviewed under "Delegated reviews" in 005 research.md);
  // {logo} is the untranslated italic "FaceBreak" (FR-013).
  'bar.share': 'Share',
  'share.header': '{classifier} prediction brought to you by {logo}',
  'share.chooserTitle': 'Send to…',
  'share.failed': 'Failed to share image',
};

export const EN_MESSAGES: MessageTable = { ...EN_RESULTS, ...APP_EN };

/** The English Messages function. */
export const EN: ReturnType<typeof createMessages> = createMessages(EN_MESSAGES);
