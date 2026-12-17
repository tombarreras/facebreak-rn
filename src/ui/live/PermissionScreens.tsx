// Explanation, denied and permanently-denied screens (FR-002 to FR-006; research A-7, A-14).
import type { LiveScreenMode, Messages } from '@facebreak/core';

import { MessageScreen } from './MessageScreen';

export interface PermissionScreensProps {
  readonly mode: LiveScreenMode;
  /** True when the explanation was showing when the prompt opened (requesting from not-asked). */
  readonly requestingFromExplanation: boolean;
  readonly galleryBuilt: boolean;
  readonly messages: Messages;
  readonly onContinue: () => void;
  readonly onAskAgain: () => void;
  readonly onOpenSettings: () => void;
}

/** The permission screen for the mode, or null when the mode is not a permission mode. */
export function PermissionScreens({ mode, requestingFromExplanation, galleryBuilt, messages, onContinue, onAskAgain, onOpenSettings }: PermissionScreensProps) {
  const withGallery = (text: string) => (galleryBuilt ? `${text} ${messages('permission.denied.gallery')}` : text);
  if (mode === 'explain' || (mode === 'requesting' && requestingFromExplanation)) {
    return (
      <MessageScreen
        testID="permission-explanation"
        title={messages('permission.explain.title')}
        message={messages('permission.explain.body')}
        action={{ testID: 'permission-continue', label: messages('permission.explain.continue'), onPress: onContinue, disabled: mode === 'requesting' }}
      />
    );
  }
  if (mode === 'denied' || mode === 'requesting') {
    return (
      <MessageScreen
        testID="permission-denied"
        message={withGallery(messages('permission.denied.body'))}
        action={{ testID: 'permission-ask-again', label: messages('permission.denied.askAgain'), onPress: onAskAgain, disabled: mode === 'requesting' }}
      />
    );
  }
  if (mode === 'permanently-denied') {
    return (
      <MessageScreen
        testID="permission-blocked"
        message={withGallery(messages('permission.blocked.body'))}
        action={{ testID: 'permission-open-settings', label: messages('permission.blocked.openSettings'), onPress: onOpenSettings }}
      />
    );
  }
  return null;
}
