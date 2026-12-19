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
  // 006 contracts/premium-ui.md § Strings (reviewed under "Delegated reviews" in 006 research.md).
  'premium.title': 'Premium',
  'premium.status.free': 'You are using the Free version',
  'premium.status.pending': 'Your Premium purchase is pending',
  'premium.status.premium': 'You are using the Premium version',
  'premium.status.checking': 'Checking your purchases…',
  'premium.description.free': 'Upgrade to unlock two phenomenal extra classifiers: Ancestry and Character Flaws!',
  'premium.description.pending': 'Great things await you, as soon as your payment or approval goes through!',
  'premium.description.premium': 'You are an elite patron, the best of the best of the best! Of the best!',
  'premium.product.name': 'FaceBreak Premium',
  'premium.product.description': 'Unlocks the Ancestry and Character Flaws classifiers. One purchase, yours to keep.',
  'premium.price': '{price} ({currency})',
  'premium.price.unavailable': 'Unavailable',
  'premium.purchase': 'Purchase Premium!',
  'premium.restore': 'Restore Purchases',
  'premium.back': 'Back',
  'premium.disabled.premium': 'You already have Premium.',
  'premium.disabled.pending': 'Your purchase is waiting for payment or approval.',
  'premium.disabled.unavailable': 'The store isn\'t available right now.',
  'premium.disabled.busy': 'Talking to the store…',
  'premium.outcome.success': 'Welcome to Premium! Ancestry and Character Flaws are now unlocked.',
  'premium.outcome.pending': 'Your purchase is pending. It completes once the payment or approval goes through.',
  'premium.outcome.canceled': 'Purchase canceled.',
  'premium.outcome.declined': 'The payment didn\'t go through. Check your payment method in the store, then try again.',
  'premium.outcome.error': 'The purchase couldn\'t be completed. Please try again.',
  'premium.outcome.alreadyOwned': 'You already own Premium, and it has been restored.',
  'premium.outcome.unverified': 'The purchase couldn\'t be verified. Try Restore Purchases, or contact support through the store.',
  'premium.outcome.unavailable': 'Purchases aren\'t available on this device right now. Please try again later.',
  'premium.restore.found': 'Your Premium purchase has been restored.',
  'premium.restore.none': 'No previous Premium purchase was found for the account signed in to the store.',
  'premium.restore.unreachable': 'The store couldn\'t be reached. Please try again later.',
  'premium.pending.failed': 'Your pending Premium purchase didn\'t go through.',
  'premium.lost': 'Premium is no longer active on this store account.',
  'premium.lost.switched': 'Premium is no longer active on this store account, so FaceBreak switched to {classifier}.',
  'indicator.free': 'Free version. Open Premium',
  'indicator.pending': 'Premium purchase pending. Open Premium',
  'indicator.premium': 'Premium version. Open Premium',
};

export const EN_MESSAGES: MessageTable = { ...EN_RESULTS, ...APP_EN };

/** The English Messages function. */
export const EN: ReturnType<typeof createMessages> = createMessages(EN_MESSAGES);
