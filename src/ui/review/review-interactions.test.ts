// 007 contracts/review.md § Wiring (T099; A-11).
import { INTERACTION_KINDS } from '@facebreak/core';

import { createReviewInteractions } from './review-interactions';

function setup(request = false) {
  const trigger = { classifierChanged: jest.fn(() => ({ request })), otherInteraction: jest.fn() };
  const port = { request: jest.fn(() => Promise.resolve()) };
  return { trigger, port, review: createReviewInteractions(trigger, port) };
}

describe('createReviewInteractions (007)', () => {
  it('a changed classifier counts; on {request: true} the port is asked once', () => {
    const { trigger, port, review } = setup(true);
    review.classifierChosen({ changed: true, openPremium: false });
    expect(trigger.classifierChanged).toHaveBeenCalledTimes(1);
    expect(port.request).toHaveBeenCalledTimes(1);
  });

  it('a changed classifier without a request does not ask the port', () => {
    const { port, review } = setup(false);
    review.classifierChosen({ changed: true, openPremium: false });
    expect(port.request).not.toHaveBeenCalled();
  });

  it('choosing the current classifier does nothing (A-11)', () => {
    const { trigger, port, review } = setup(true);
    review.classifierChosen({ changed: false, openPremium: false });
    expect(trigger.classifierChanged).not.toHaveBeenCalled();
    expect(trigger.otherInteraction).not.toHaveBeenCalled();
    expect(port.request).not.toHaveBeenCalled();
  });

  it('a locked classifier is a lockedClassifier interaction', () => {
    const { trigger, review } = setup(true);
    review.classifierChosen({ changed: false, openPremium: true });
    expect(trigger.otherInteraction).toHaveBeenCalledWith('lockedClassifier');
    expect(trigger.classifierChanged).not.toHaveBeenCalled();
  });

  it.each(INTERACTION_KINDS)('interaction(%s) is forwarded', (kind) => {
    const { trigger, review } = setup();
    review.interaction(kind);
    expect(trigger.otherInteraction).toHaveBeenCalledWith(kind);
  });

  it('a rejecting port never surfaces', async () => {
    const trigger = { classifierChanged: () => ({ request: true }), otherInteraction: jest.fn() };
    const review = createReviewInteractions(trigger, { request: () => Promise.reject(new Error('x')) });
    expect(() => review.classifierChosen({ changed: true, openPremium: false })).not.toThrow();
    await Promise.resolve();
  });
});
