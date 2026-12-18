// Screen-reader announcement policy (FR-030, FR-042; data-model.md AnnouncementGate; research A-5, A-38).

export const LIVE_ANNOUNCEMENT_INTERVAL_MS = 5000;

export type LiveAnnouncementKind = 'result' | 'no-face';

export class AnnouncementGate {
  private lastAnnouncedText: string | null = null;
  private lastLiveAnnouncementMs: number | null = null;
  private announcedInitialNoFace = false;
  private lastKind: LiveAnnouncementKind | null = null;
  /** The current state, refused only because of the 5 s limit; announced by pendingLive (A-38). */
  private pending: { readonly text: string; readonly kind: LiveAnnouncementKind } | null = null;

  /** The preview (re)started: the first no-face state is announced once again. */
  startSession(): void {
    this.lastAnnouncedText = null;
    this.lastLiveAnnouncementMs = null;
    this.announcedInitialNoFace = false;
    this.lastKind = null;
    this.pending = null;
  }

  /**
   * The text to announce for a live state, or null. Results and no-face share one limit of one
   * announcement per 5 s; identical text is never repeated; no-face is announced only for the first
   * no-face state of the session or on a face → no-face change. A change refused only because of
   * the limit stays pending (the latest one only) until pendingLive announces it.
   */
  offerLive(text: string, kind: LiveAnnouncementKind, nowMs: number): string | null {
    const previousKind = this.lastKind;
    this.lastKind = kind;
    // The same state offered again: it stays pending, and pendingLive decides when.
    if (this.pending !== null && this.pending.text === text && this.pending.kind === kind) return null;
    // Any other state replaces whatever was pending: only the current state is ever announced.
    this.pending = null;
    if (text === '' || text === this.lastAnnouncedText) return null;
    if (kind === 'no-face') {
      const initial = previousKind === null && !this.announcedInitialNoFace;
      const change = previousKind === 'result';
      if (!initial && !change) return null;
    }
    if (!this.limitPassed(nowMs)) {
      this.pending = { text, kind };
      return null;
    }
    return this.announce(text, kind, nowMs);
  }

  /** When the pending text may be announced, or null when nothing is pending. */
  pendingDueAtMs(): number | null {
    if (this.pending === null) return null;
    return (this.lastLiveAnnouncementMs ?? 0) + LIVE_ANNOUNCEMENT_INTERVAL_MS;
  }

  /** The pending text, once the 5 s limit has passed (one announcement, never a queue), or null. */
  pendingLive(nowMs: number): string | null {
    const pending = this.pending;
    if (pending === null || !this.limitPassed(nowMs)) return null;
    this.pending = null;
    if (pending.text === this.lastAnnouncedText) return null;
    return this.announce(pending.text, pending.kind, nowMs);
  }

  /** One-off messages (004/006/007) are always announced and do not use the live limit. */
  offerOneOff(text: string): string {
    return text;
  }

  private limitPassed(nowMs: number): boolean {
    return this.lastLiveAnnouncementMs === null || nowMs - this.lastLiveAnnouncementMs >= LIVE_ANNOUNCEMENT_INTERVAL_MS;
  }

  private announce(text: string, kind: LiveAnnouncementKind, nowMs: number): string {
    this.lastAnnouncedText = text;
    this.lastLiveAnnouncementMs = nowMs;
    if (kind === 'no-face') this.announcedInitialNoFace = true;
    return text;
  }
}
