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

/** 002's announcement helper (FR-042): one polite announcement; 007's number dialog uses it too. */
export function announce(text: string | null | undefined): void {
  if (text) AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
}

export function useAnnouncements(view: Pick<LiveViewState, 'lines' | 'noFace' | 'accessibleText'>, { sessionKey, enabled, now = Date.now }: UseAnnouncementsOptions): void {
  const gate = useRef<AnnouncementGate | null>(null);
  gate.current ??= new AnnouncementGate();
  /** Announces a change the 5 s limit held back, once the limit has passed (A-38). */
  const catchUp = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelCatchUp = () => {
    if (catchUp.current !== null) clearTimeout(catchUp.current);
    catchUp.current = null;
  };

  useEffect(() => {
    cancelCatchUp();
    gate.current?.startSession();
  }, [sessionKey]);

  const kind = view.lines.length > 0 ? 'result' : view.noFace ? 'no-face' : null;
  useEffect(() => {
    if (!enabled || kind === null) return undefined;
    const current = gate.current;
    if (!current) return undefined;
    announce(current.offerLive(view.accessibleText, kind, now()));
    const due = current.pendingDueAtMs();
    if (due !== null) {
      catchUp.current = setTimeout(
        () => {
          catchUp.current = null;
          announce(current.pendingLive(now()));
        },
        Math.max(0, due - now()),
      );
    }
    return cancelCatchUp;
    // `now` is a clock, not an input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, kind, view.accessibleText]);

  useEffect(() => cancelCatchUp, []);
}
