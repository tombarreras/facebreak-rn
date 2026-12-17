// Why the live result is reset (FR-018; data-model.md ResetReason). Every reason clears the
// averaging window, the displayed lines, the throttle timestamp and the failure tracker.

export const RESET_REASONS = ['classifier-changed', 'no-face', 'lens-switched', 'camera-restarted', 'analysis-time-changed', 'retry'] as const;

export type ResetReason = (typeof RESET_REASONS)[number];
