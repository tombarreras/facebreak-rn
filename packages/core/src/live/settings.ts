// Live-screen settings with the native defaults (data-model.md LiveSettings; contracts/catalogue.md
// § Settings). 007 replaces CONSTANT_SETTINGS with stored settings that fire change events.

export interface LiveSettings {
  /** Face box line colour (native pref_key_face_box_line_color). */
  readonly boxColor: string;
  /** Face box line width in device pixels (pref_key_face_box_line_width). */
  readonly boxWidthPx: number;
  /** Result text colour (pref_key_classifier_text_color). */
  readonly textColor: string;
  /** Result text size multiplier; 1.0 is Medium (pref_key_classifier_text_size). */
  readonly fontScale: number;
  /** Live face detection mode (lpfdpm). */
  readonly performanceMode: 'fast' | 'accurate';
  /** Averaging window in seconds (pref_key_live_preview_prediction_averaging_seconds). */
  readonly analysisTimeS: number;
}

export const DEFAULT_LIVE_SETTINGS: LiveSettings = {
  boxColor: '#00FF00',
  boxWidthPx: 5,
  textColor: '#FFFFFF',
  fontScale: 1.0,
  performanceMode: 'fast',
  analysisTimeS: 5,
};

export interface SettingsSource {
  get(): LiveSettings;
  /** Calls `listener` after every change; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

/** 002's settings: the native defaults, never changing. */
export const CONSTANT_SETTINGS: SettingsSource = {
  get: () => DEFAULT_LIVE_SETTINGS,
  subscribe: () => () => undefined,
};

/** The averaging window in milliseconds: round(analysisTimeS) × 1000, as native. */
export function analysisWindowMs(settings: Pick<LiveSettings, 'analysisTimeS'>): number {
  return Math.round(settings.analysisTimeS) * 1000;
}
