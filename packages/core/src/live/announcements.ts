// Screen-reader announcement policy (FR-030, FR-042; data-model.md AnnouncementGate; research A-5).

export const LIVE_ANNOUNCEMENT_INTERVAL_MS = 5000;

export type LiveAnnouncementKind = 'result' | 'no-face';

export class AnnouncementGate {
  private lastAnnouncedText: string | null = null;
  private lastLiveAnnouncementMs: number | null = null;
  private announcedInitialNoFace = false;
  private lastKind: LiveAnnouncementKind | null = null;

  /** The preview (re)started: the first no-face state is announced once again. */
  startSession(): void {
    this.lastAnnouncedText = null;
    this.lastLiveAnnouncementMs = null;
    this.announcedInitialNoFace = false;
    this.lastKind = null;
  }

  /**
   * The text to announce for a live state, or null. Results and no-face share one limit of one
   * announcement per 5 s; identical text is never repeated; no-face is announced only for the first
   * no-face state of the session or on a face → no-face change.
   */
  offerLive(text: string, kind: LiveAnnouncementKind, nowMs: number): string | null {
    const previousKind = this.lastKind;
    this.lastKind = kind;
    if (text === '' || text === this.lastAnnouncedText) return null;
    if (kind === 'no-face') {
      const initial = previousKind === null && !this.announcedInitialNoFace;
      const change = previousKind === 'result';
      if (!initial && !change) return null;
    }
    if (this.lastLiveAnnouncementMs !== null && nowMs - this.lastLiveAnnouncementMs < LIVE_ANNOUNCEMENT_INTERVAL_MS) return null;
    this.lastAnnouncedText = text;
    this.lastLiveAnnouncementMs = nowMs;
    if (kind === 'no-face') this.announcedInitialNoFace = true;
    return text;
  }

  /** One-off messages (004/006/007) are always announced and do not use the live limit. */
  offerOneOff(text: string): string {
    return text;
  }
}
