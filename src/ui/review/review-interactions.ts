// What the screens report to the in-app review trigger (007 contracts/review.md § Wiring; FR-070,
// FR-071, A-11). A different, unlocked classifier adds to the streak and may ask the review port; a
// locked classifier and every other control start the streak again. AppState changes and rotation
// are not interactions and are never reported.
import type { InteractionKind, ReviewPort, ReviewTrigger } from '@facebreak/core';

export interface ReviewInteractions {
  /** After a classifier choice: `changed` when the selection moved to a different classifier; `openPremium` when it was locked. */
  classifierChosen(result: { readonly changed: boolean; readonly openPremium: boolean }): void;
  /** Any other control. */
  interaction(kind: InteractionKind): void;
}

export function createReviewInteractions(trigger: Pick<ReviewTrigger, 'classifierChanged' | 'otherInteraction'>, port: ReviewPort): ReviewInteractions {
  return {
    classifierChosen({ changed, openPremium }) {
      if (openPremium) {
        trigger.otherInteraction('lockedClassifier');
        return;
      }
      if (!changed) return;
      if (trigger.classifierChanged().request) {
        // FR-074: the result is unknown; the port never rejects, but a broken one must not surface.
        port.request().catch(() => undefined);
      }
    },
    interaction(kind) {
      trigger.otherInteraction(kind);
    },
  };
}

/** Reports nothing (screens rendered without services, and tests of other behaviour). */
export const NO_REVIEW_INTERACTIONS: ReviewInteractions = {
  classifierChosen: () => undefined,
  interaction: () => undefined,
};
