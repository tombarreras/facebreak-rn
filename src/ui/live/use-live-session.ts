// Wires the live screen (002 research §1, §7): frame source + LivePipeline + liveScreenReducer.
// All decisions are in the core; this hook only feeds events in and runs the adapters.
import type {
  AppLocale,
  Localization,
  BuiltFeature,
  CameraSet,
  Catalogue,
  ClassifierDefinition,
  Entitlements,
  EntitlementStatusSource,
  Frame,
  FrameSource,
  FrameSourceError,
  Lens,
  LiveScreenMode,
  LiveScreenState,
  LiveSettings,
  LiveViewState,
  Messages,
  ModelName,
  OpenPremium,
  PermissionAnswer,
  PickerEntry,
  PreferenceStore,
  Rect,
  ResetReason,
  Scores,
  SettingsSource,
} from '@facebreak/core';
import {
  bottomBarEntries,
  findClassifier,
  INITIAL_LIVE_SCREEN_STATE,
  isFrameSourceError,
  isGenderedLocale,
  LivePipeline,
  mapPermission,
  modelsToLoad,
  liveScreenReducer,
  pickerEntries,
  resumeKeepsWindow,
  screenMode,
  shouldRunCamera,
} from '@facebreak/core';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import type { PermissionAdapter } from '../../adapters/camera/permissions';
import { logDeveloperDetail } from '../../adapters/dev-log';
import type { AppServices, LoadedModel, ModelCache } from '../app-services';
import { createAppServices } from '../app-services';
import type { ShareEnvironment } from '../share/share-environment';

export type { LoadedModel };

export interface PreviewProps {
  readonly source: FrameSource;
  readonly lens: Lens;
  readonly mirrored: boolean;
  /** The camera view reports a device error. */
  readonly onError: (message: string) => void;
}

export interface DiagnosticsProps {
  readonly sourceId: string;
  readonly frameCount: number;
  readonly lens: Lens | null;
  readonly premiumRequests: number;
  readonly metrics: LiveViewState['metrics'];
  /** 007 A-24: the settings in use, for test diagnostics. */
  readonly settings?: LiveSettings;
}

/** Everything the live screen needs from the platform, injectable for tests. */
export interface LiveEnvironment {
  /** The frame source's ID before one is running ('camera' or the fixture argument). */
  readonly sourceId: string;
  createSource(lens: Lens): FrameSource;
  readonly permissions: PermissionAdapter;
  detectCameras(): Promise<CameraSet>;
  createDetector(performanceMode: LiveSettings['performanceMode']): (frame: Frame) => Promise<Rect[]>;
  loadModel(name: ModelName): Promise<LoadedModel>;
  readonly catalogue: Catalogue;
  readonly entitlements: Entitlements;
  readonly openPremium?: OpenPremium;
  readonly settings: SettingsSource;
  readonly messages: Messages;
  /** The display locale (003 FR-009, FR-026); default en. Gendered wording follows isGenderedLocale. */
  readonly locale?: AppLocale;
  /** 008: whether the language has gendered wording (pseudo-locales decide from their table); default isGenderedLocale(locale). */
  readonly genderedLocale?: boolean;
  /** 008: the layout and share-image direction (FR-017); default ltr. */
  readonly direction?: Localization['direction'];
  /** 008: the resolved localization, shown by the test diagnostics strip. */
  readonly localization?: Pick<Localization, 'tag' | 'direction' | 'genderedLocale'>;
  /** 003: where the chosen classifier is saved (FR-032); default in-memory (nothing persists). */
  readonly preferences?: PreferenceStore;
  readonly built: ReadonlySet<BuiltFeature>;
  /**
   * 004 research §8: the selection, model cache and detectors shared with the still screen. When
   * absent, the session makes its own from this environment (tests).
   */
  readonly services?: AppServices;
  renderPreview(props: PreviewProps): ReactNode;
  renderDiagnostics(props: DiagnosticsProps): ReactNode;
  /** 005: the share composer, target, files and review-streak sink (shared with the still screen). */
  readonly share?: ShareEnvironment;
  /** 006: the entitlement status the premium indicator shows (FR-020); absent → no indicator. */
  readonly premiumStatus?: EntitlementStatusSource;
  /** 006: test builds' tappable controls (the fake store's); production renders nothing. */
  renderTestControls?(): ReactNode;
}

export interface LiveSession {
  readonly state: LiveScreenState;
  readonly mode: LiveScreenMode;
  readonly view: LiveViewState;
  readonly source: FrameSource | null;
  /** Increments on every camera (re)start. */
  readonly sessionKey: number;
  readonly frameCount: number;
  readonly settings: LiveSettings;
  readonly classifier: ClassifierDefinition;
  readonly picker: readonly PickerEntry[];
  readonly bottomBar: ReturnType<typeof bottomBarEntries>;
  readonly premiumRequests: number;
  /** The explanation was showing when the prompt opened. */
  readonly requestingFromExplanation: boolean;
  readonly continueToPrompt: () => void;
  readonly askAgain: () => void;
  readonly openSettings: () => void;
  readonly retry: () => void;
  readonly switchLens: () => void;
  readonly choose: (classifierId: string) => void;
  readonly sourceFailed: (message: string) => void;
  /** 005: the share sheet opened (true) or closed (false); a pause while open keeps the averaging window (A-13). */
  readonly shareSheet: (open: boolean) => void;
}

/** The adapters the pipeline calls: the current detector and the shared loaded models. */
class PipelinePorts {
  constructor(
    private detector: (frame: Frame) => Promise<Rect[]>,
    private readonly models: ModelCache,
  ) {}

  setDetector(detector: (frame: Frame) => Promise<Rect[]>): void {
    this.detector = detector;
  }

  hasModel(name: ModelName): boolean {
    return this.models.has(name);
  }

  readonly detectFaces = (frame: Frame): Promise<Rect[]> => this.detector(frame);

  readonly classify = (model: ModelName, tensor: Uint8Array): Promise<Scores> => this.models.classify(model, tensor);
}

interface CameraSnapshot {
  readonly source: FrameSource | null;
  readonly frameCount: number;
  /** Increments on every camera (re)start. */
  readonly sessionKey: number;
}

/**
 * The running frame source as an external store: the camera effect starts and stops sources, and
 * the screen reads the current one (and its frame count) through useSyncExternalStore.
 */
class CameraSession {
  private snapshot: CameraSnapshot = { source: null, frameCount: 0, sessionKey: 0 };
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): CameraSnapshot => this.snapshot;

  begin(source: FrameSource): void {
    this.publish({ source, frameCount: 0, sessionKey: this.snapshot.sessionKey + 1 });
  }

  frame(source: FrameSource): void {
    if (this.snapshot.source === source) this.publish({ ...this.snapshot, frameCount: this.snapshot.frameCount + 1 });
  }

  end(source: FrameSource): void {
    if (this.snapshot.source === source) this.publish({ ...this.snapshot, source: null });
  }

  private publish(next: CameraSnapshot): void {
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}

const FIXTURE_ERRORS: ReadonlySet<FrameSourceError['code']> = new Set(['fixture-not-found', 'decode-failed']);

/** Fixture errors are test-build configuration errors: the screen shows frame-source-error (001 contract). */
export function isFixtureError(error: FrameSourceError | null): boolean {
  return error !== null && FIXTURE_ERRORS.has(error.code);
}

function toSourceError(error: unknown): FrameSourceError {
  if (isFrameSourceError(error)) return { code: error.code, message: error.message, ...(error.fixtureId !== undefined ? { fixtureId: error.fixtureId } : {}) };
  return { code: 'camera-unavailable', message: error instanceof Error ? error.message : String(error) };
}

export function useLiveSession(env: LiveEnvironment, focused: boolean): LiveSession {
  // 004 research §8: shared with the still screen when the app provides them.
  const [services] = useState<AppServices>(
    () =>
      env.services ??
      createAppServices({
        catalogue: env.catalogue,
        entitlements: env.entitlements,
        ...(env.openPremium ? { openPremium: env.openPremium } : {}),
        ...(env.preferences ? { preferences: env.preferences } : {}),
        loadModel: (name) => env.loadModel(name),
        createDetector: (mode) => env.createDetector(mode),
      }),
  );
  const [state, dispatch] = useReducer(liveScreenReducer, INITIAL_LIVE_SCREEN_STATE);
  const [settings, setSettings] = useState<LiveSettings>(() => env.settings.get());
  const [camera] = useState(() => new CameraSession());
  const { source, frameCount, sessionKey } = useSyncExternalStore(camera.subscribe, camera.getSnapshot);
  const [restartToken, setRestartToken] = useState(0);
  const [modelToken, setModelToken] = useState(0);
  const [requestingFromExplanation, setRequestingFromExplanation] = useState(false);

  const mode = screenMode(state);
  const classifier = findClassifier(env.catalogue, state.classifierId) ?? env.catalogue[0];
  if (!classifier) throw new Error('The classifier catalogue is empty');

  // --- pipeline -------------------------------------------------------------------------------
  // One detector per performance mode, handed to the pipeline's ports when it changes.
  const detect = useMemo(() => services.createDetector(settings.performanceMode), [services, settings.performanceMode]);
  const [ports] = useState(() => new PipelinePorts(detect, services.models));
  useEffect(() => {
    ports.setDetector(detect);
  }, [ports, detect]);
  const locale: AppLocale = env.locale ?? 'en';
  const genderedLocale = env.genderedLocale ?? isGenderedLocale(locale);
  const [pipeline] = useState(
    () => new LivePipeline({ detectFaces: ports.detectFaces, classify: ports.classify }, { classifier, settings, messages: env.messages, locale, genderedLocale }),
  );
  // 008 FR-035: a language change takes effect on the next frame; averages are kept.
  useEffect(() => {
    pipeline.setLocalization({ messages: env.messages, formatLocale: locale, genderedLocale });
  }, [pipeline, env.messages, locale, genderedLocale]);
  const view = useSyncExternalStore(
    useCallback((listener: () => void) => pipeline.subscribe(listener), [pipeline]),
    () => pipeline.state,
  );

  // --- saved selection (003 contracts/selection-persistence.md § Live screen) ----------------
  // Nothing is loaded or classified until the saved selection is read, so the first classifier
  // is the restored one (FR-032); the screen shows its normal starting state meanwhile.
  const selection = services.selection;
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  useEffect(() => {
    const switchTo = (id: string) => {
      const next = findClassifier(env.catalogue, id);
      if (!next) return;
      dispatch({ type: 'classifier-selected', classifierId: next.id });
      pipeline.setClassifier(next);
    };
    const off = selection.subscribe(switchTo);
    let cancelled = false;
    void services.startSelection().then(() => {
      if (cancelled) return;
      readyRef.current = true;
      setReady(true);
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [selection, services, env.catalogue, pipeline]);
  // A pending saved premium classifier is applied when the entitlement arrives (FR-035, A-8).
  useEffect(() => env.entitlements.subscribe(() => selection.entitlementsChanged()), [env.entitlements, selection]);

  // Models: loaded once per mount and per new classifier (research §4); a failure shows
  // "Analysis unavailable" at once (A-24); retry loads again (A-23).
  const modelFailed = useRef(false);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    // The classifier's models, plus GenderModel2 for gendered wording in a gendered locale (FR-026).
    const missing = modelsToLoad(classifier, genderedLocale).filter((m) => !ports.hasModel(m));
    if (missing.length === 0) return;
    services.models.ensure(missing).then(
      () => {
        if (cancelled) return;
        modelFailed.current = false;
        pipeline.setModelError(false);
      },
      () => {
        if (cancelled) return;
        modelFailed.current = true;
        pipeline.setModelError(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [ready, classifier, genderedLocale, services, pipeline, ports, modelToken]);

  useEffect(() => {
    dispatch({ type: view.analysisError ? 'analysis-error' : 'analysis-recovered' });
  }, [view.analysisError]);

  // --- permission and cameras -----------------------------------------------------------------
  const asked = useRef(env.permissions.previouslyRefused === true);
  const lastAnswer = useRef<PermissionAnswer>(env.permissions.previouslyRefused === true ? 'refused' : null);
  const checkPermission = useCallback(() => {
    dispatch({ type: 'permission-checked', permission: mapPermission(env.permissions.status(), asked.current, lastAnswer.current) });
  }, [env]);
  const detectCameras = useCallback(() => {
    env.detectCameras().then(
      (cameras) => dispatch({ type: 'cameras-detected', cameras }),
      () => dispatch({ type: 'cameras-detected', cameras: { front: false, back: false } }),
    );
  }, [env]);
  // Settings are read on focus and on return to the foreground (FR-018 analysis time).
  const refreshSettings = useCallback(() => setSettings(env.settings.get()), [env]);
  // 007: and on every change of the stored settings (FR-021, FR-022): a new analysis time restarts
  // the averaging window, a new performance mode reaches the detector on the next frame.
  useEffect(() => env.settings.subscribe(() => setSettings(env.settings.get())), [env]);
  useEffect(() => {
    pipeline.setSettings(settings);
  }, [pipeline, settings]);

  useEffect(() => {
    checkPermission();
    detectCameras();
  }, [checkPermission, detectCameras]);

  // The system prompt shows only after Continue or Ask again, right before the camera starts (FR-001).
  const requestInFlight = useRef(false);
  useEffect(() => {
    if (!state.requesting || requestInFlight.current) return;
    requestInFlight.current = true;
    const answered = (granted: boolean) => {
      requestInFlight.current = false;
      asked.current = true;
      lastAnswer.current = granted ? 'granted' : 'refused';
      dispatch({ type: 'permission-answered', permission: mapPermission(env.permissions.status(), true, lastAnswer.current) });
    };
    env.permissions.request().then(answered, (error: unknown) => {
      // 008 FR-024: the user sees the denied screen; the detail goes to the local log only.
      logDeveloperDetail('permission', error);
      answered(false);
    });
  }, [state.requesting, env]);

  // --- lifecycle (FR-005, FR-036) -------------------------------------------------------------
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        dispatch({ type: 'app-foreground' });
        checkPermission();
        detectCameras();
        refreshSettings();
      } else if (next === 'background') {
        dispatch({ type: 'app-background' });
      }
    });
    return () => subscription.remove();
  }, [checkPermission, detectCameras, refreshSettings]);

  // Focus changes adjust state during render (React's pattern for a changed prop); the
  // permission is re-checked in an effect because it reads the platform.
  const [seenFocused, setSeenFocused] = useState(focused);
  if (seenFocused !== focused) {
    setSeenFocused(focused);
    dispatch({ type: focused ? 'focus' : 'blur' });
    if (focused) setSettings(env.settings.get());
  }
  const firstFocus = useRef(true);
  useEffect(() => {
    if (firstFocus.current) {
      firstFocus.current = false;
      return;
    }
    if (focused) checkPermission();
  }, [focused, checkPermission]);

  // --- camera (re)start: every start resets the pipeline (FR-018) -----------------------------
  const running = shouldRunCamera(state);
  const lens = state.lens;
  const lastStart = useRef<{ lens: Lens; token: number } | null>(null);
  // 005 A-13: read by the restart below (this effect runs first in the same commit).
  const keepWindow = useRef(false);
  useEffect(() => {
    keepWindow.current = resumeKeepsWindow(state);
  }, [state]);
  useEffect(() => {
    if (!running || lens === null) return;
    let reason: ResetReason = 'camera-restarted';
    if (lastStart.current && lastStart.current.lens !== lens) reason = 'lens-switched';
    else if (lastStart.current && lastStart.current.token !== restartToken) reason = 'retry';
    const resumingShare = reason === 'camera-restarted' && lastStart.current !== null && keepWindow.current;
    lastStart.current = { lens, token: restartToken };
    if (resumingShare) {
      // The share sheet paused the camera: the restart keeps the averaging window (FR-009, A-13).
      keepWindow.current = false;
      dispatch({ type: 'share-pause-resumed' });
    } else {
      if (reason !== 'camera-restarted') pipeline.reset('camera-restarted');
      pipeline.reset(reason);
    }

    const next = env.createSource(lens);
    camera.begin(next);
    let stopped = false;
    const offFrames = next.subscribe((frame) => {
      camera.frame(next);
      if (readyRef.current) void pipeline.process(frame);
    });
    const onFailure = (error: FrameSourceError) => {
      if (stopped) return;
      // The permission was revoked while running: show the permission screens, not an error.
      if (error.code === 'permission-denied') checkPermission();
      else dispatch({ type: 'source-error', error });
    };
    const offErrors = next.onError(onFailure);
    next.start().catch((error: unknown) => {
      logDeveloperDetail('camera', error);
      onFailure(toSourceError(error));
    });
    return () => {
      stopped = true;
      offFrames();
      offErrors();
      void next.stop();
      camera.end(next);
    };
  }, [running, lens, restartToken, env, pipeline, camera, checkPermission]);

  // --- actions --------------------------------------------------------------------------------
  const continueToPrompt = useCallback(() => {
    setRequestingFromExplanation(true);
    dispatch({ type: 'continue-tapped' });
  }, []);
  const askAgain = useCallback(() => {
    setRequestingFromExplanation(false);
    dispatch({ type: 'ask-again-tapped' });
  }, []);
  const openSettings = useCallback(() => {
    dispatch({ type: 'open-settings-tapped' });
    void env.permissions.openSettings();
  }, [env]);
  const retry = useCallback(() => {
    dispatch({ type: 'retry-tapped' });
    setRestartToken((t) => t + 1);
    if (modelFailed.current) setModelToken((t) => t + 1);
  }, []);
  const switchLens = useCallback(() => dispatch({ type: 'switch-lens' }), []);
  const shareSheet = useCallback((open: boolean) => dispatch({ type: open ? 'share-started' : 'share-ended' }), []);
  const choose = useCallback(
    (classifierId: string) => {
      // The controller saves the choice and reports the switch through its subscription (FR-033);
      // a locked choice opens premium and is counted (003 test double).
      services.choose(classifierId);
    },
    [services],
  );
  const premiumRequests = useSyncExternalStore(services.premiumRequests.subscribe, services.premiumRequests.get);
  const sourceFailed = useCallback((message: string) => dispatch({ type: 'source-error', error: { code: 'camera-unavailable', message } }), []);

  // Entitlement changes (e.g. a purchase) re-render the picker (contracts/classifiers.md § Entitlements).
  const entitlementVersion = useSyncExternalStore(
    useCallback((listener: () => void) => env.entitlements.subscribe(listener), [env.entitlements]),
    useCallback(() => env.catalogue.map((c) => (env.entitlements.isLocked(c.id) ? '1' : '0')).join(''), [env.catalogue, env.entitlements]),
  );
  const picker = useMemo(
    () => pickerEntries(env.catalogue, env.entitlements, state.classifierId, env.messages),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entitlementVersion changes when isLocked does
    [env, state.classifierId, entitlementVersion],
  );
  const bottomBar = useMemo(() => bottomBarEntries(state, env.built), [state, env.built]);

  return {
    state,
    mode,
    view,
    source,
    sessionKey,
    frameCount,
    settings,
    classifier,
    picker,
    bottomBar,
    premiumRequests,
    requestingFromExplanation,
    continueToPrompt,
    askAgain,
    openSettings,
    retry,
    switchLens,
    choose,
    sourceFailed,
    shareSheet,
  };
}
