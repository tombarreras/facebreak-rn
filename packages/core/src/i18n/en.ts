// English strings (contracts/live-screen.md § Strings), reviewed under "Delegated reviews" in
// specs/002-live-camera-classification/research.md. 008 translates them.
import type { MessageTable } from './messages.ts';
import { createMessages } from './messages.ts';

export const EN_MESSAGES: MessageTable = {
  'classifier.age': 'Age',
  'age.apparent': 'Apparent age:',
  'age.years': 'years',
  'age.to': 'to',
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
  'picker.locked': 'locked, premium',
  'picker.hint': 'Opens the list of classifiers',
  'lens.switch': 'Switch camera',
  'lens.front': 'Front camera',
  'lens.back': 'Back camera',
};

/** The English Messages function. */
export const EN: ReturnType<typeof createMessages> = createMessages(EN_MESSAGES);
