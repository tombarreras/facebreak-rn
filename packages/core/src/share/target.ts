// Ports of the share flow (research §10, A-17). The request carries only the file, its type and the
// chooser title: there is no text, subject or URL field, so nothing else can be attached (FR-020).
import type { SHARE_MIME_TYPE } from './compose.ts';

export interface ShareRequest {
  readonly fileUri: string;
  readonly mimeType: typeof SHARE_MIME_TYPE;
  /** Android chooser title ("Send to…", FR-019); iOS shows none. */
  readonly chooserTitle: string;
}

/** The system share sheet, or the recording fake in test builds. Rejects on failure. */
export interface ShareTarget {
  share(request: ShareRequest): Promise<'completed' | 'cancelled'>;
}

/** 007's review streak: every Share tap is a non-classifier interaction (FR-029, A-17). */
export interface InteractionSink {
  nonClassifierInteraction(): void;
}
