// Screen-reader announcements of live results (FR-030, FR-042): the core AnnouncementGate decides,
// this hook only calls the platform. Polite: queued behind the user's current speech.
import type { LiveViewState } from '@facebreak/core';
import { AnnouncementGate } from '@facebreak/core';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';

export interface UseAnnouncementsOptions {
  /** Changes on every preview start: the gate starts a new session (A-5). */
  readonly sessionKey: number;
  /** Only announce while the live preview shows. */
  readonly enabled: boolean;
  readonly now?: () => number;
}

export function useAnnouncements(view: Pick<LiveViewState, 'lines' | 'noFace' | 'accessibleText'>, { sessionKey, enabled, now = Date.now }: UseAnnouncementsOptions): void {
  const gate = useRef<AnnouncementGate | null>(null);
  gate.current ??= new AnnouncementGate();

  useEffect(() => {
    gate.current?.startSession();
  }, [sessionKey]);

  const kind = view.lines.length > 0 ? 'result' : view.noFace ? 'no-face' : null;
  useEffect(() => {
    if (!enabled || kind === null) return;
    const text = gate.current?.offerLive(view.accessibleText, kind, now());
    if (text) AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
    // `now` is a clock, not an input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, kind, view.accessibleText]);
}
