// Runs the still session (004 contracts/still-screen.md § Lifecycle; research §6): the controller
// feeds events into the app-wide store and runs the reducer's effects on the adapters; every result
// comes back as an event carrying its token or sequence number, so the core drops stale ones (FR-017).
// The hook binds one mounted StillScreen to the controller.
import type {
  AppLocale,
  Localization,
  BuiltFeature,
  CameraSet,
  ImageOrigin,
  ImageSource,
  ImageSourceKind,
  LiveSettings,
  Messages,
  PermissionStatus,
  PickerEntry,
  SettingsSource,
  StillEffect,
  StillEvent,
  StillImage,
  StillMetricsSnapshot,
  StillOutcome,
  StillRequest,
  StillState,
  StillView,
  Viewport,
} from '@facebreak/core';
import {
  AnnouncementGate,
  classifyStill,
  findClassifier,
  imageRequest,
  isAppCacheUri,
  isGenderedLocale,
  mapPermission,
  modelsToLoad,
  pickerEntries,
  STILL_FILL,
  stillAnnouncement,
  stillBottomBarEntries,
  StillMetrics,
  stillView,
  WORKING_JPEG_QUALITY,
  WORKING_MAX_SIDE,
} from '@facebreak/core';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

import { closeImage, openImage, prepareImage } from '../../../modules/still-image';
import { logDeveloperDetail } from '../../adapters/dev-log';
import type { PermissionAdapter } from '../../adapters/camera/permissions';
import { cacheRootUri, deleteFile, workingCopyPath } from '../../adapters/still/still-files';
import { renderStillFrame } from '../../adapters/still/still-renderer';
import type { AppServices } from '../app-services';
import type { ShareEnvironment } from '../share/share-environment';
import type { StillSnapshot } from './still-store';
import { StillStore } from './still-store';

/** What the test-only controls (src/testing/still-test-controls.tsx) are given. */
export interface StillControlsProps {
  readonly state: StillState;
  readonly view: StillView;
  /** Requests per kind when the image source counts them (the scripted source), else null. */
  readonly requests: Readonly<Record<ImageSourceKind, number>> | null;
  readonly libraryWrites: number;
  /** Scripted fixtures not bundled in this build (0 for any other source). */
  readonly missingFixtures: number;
  /** The latest applied request's sequence number (0 before any). */
  readonly appliedSeq: number;
  readonly metrics: StillMetricsSnapshot;
  readonly premiumRequests: number;
  readonly presets: readonly Viewport[];
  readonly onViewport: (viewport: Viewport) => void;
}

/** Everything the still screen needs from the platform, injectable for tests. */
export interface StillEnvironment {
  readonly services: AppServices;
  readonly imageSource: ImageSource & { readonly requests?: Readonly<Record<ImageSourceKind, number>>; readonly libraryWrites?: number; readonly missingFixtures?: number };
  readonly permissions: PermissionAdapter;
  detectCameras(): Promise<CameraSet>;
  readonly settings: SettingsSource;
  readonly messages: Messages;
  readonly locale: AppLocale;
  /** 008: whether the language has gendered wording; default isGenderedLocale(locale). */
  readonly genderedLocale?: boolean;
  /** 008: the layout and share-image direction (FR-017); default ltr. */
  readonly direction?: Localization['direction'];
  readonly built: ReadonlySet<BuiltFeature>;
  /** Test builds: the `stillViewports` presets. */
  readonly presets: readonly Viewport[];
  readonly now?: () => number;
  renderControls(props: StillControlsProps): ReactNode;
  /** 005: the share composer, target, files and review-streak sink (shared with the live screen). */
  readonly share?: ShareEnvironment;
}

const SETTINGS_KEY = (env: StillEnvironment): string => env.settings.get().performanceMode;

const announce = (text: string) => {
  if (text) AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
};

/** A prepared working copy is usable only with whole, positive sides within the working limit. */
export function validPreparedSize(width: unknown, height: unknown): boolean {
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= WORKING_MAX_SIDE;
  return ok(width) && ok(height);
}

/**
 * The still session's effect runner. One per process (getStillController), like the store, so a
 * result that arrives while no still screen is mounted is still applied or dropped by the reducer and
 * never throws (Edge Cases).
 */
export class StillController {
  readonly store = new StillStore();
  readonly metrics: StillMetrics;
  private readonly gate = new AnnouncementGate();
  private readonly origins = new Map<number, ImageOrigin>();
  private readonly handles = new Map<string, Promise<number>>();
  /** Classifications run one at a time; a superseded one is skipped when its turn comes. */
  private queue: Promise<void> = Promise.resolve();
  private exit: (() => void) | null = null;
  private appliedSeqValue = 0;

  constructor(public env: StillEnvironment) {
    this.metrics = new StillMetrics(env.now ?? (() => Date.now()));
  }

  /** 008: a language change (FR-035) applies to the next classification; results already shown stay. */
  setLocalization(localization: Pick<Localization, 'messages' | 'formatLocale' | 'genderedLocale'> & { readonly direction?: Localization['direction'] }): void {
    this.env = { ...this.env, messages: localization.messages, locale: localization.formatLocale, genderedLocale: localization.genderedLocale, ...(localization.direction ? { direction: localization.direction } : {}) };
  }

  get appliedSeq(): number {
    return this.appliedSeqValue;
  }

  /** The mounted screen's navigation back to live; null when none is mounted. */
  setExitHandler(exit: (() => void) | null): void {
    this.exit = exit;
  }

  /**
   * The still route is being removed by something other than this controller's own `exit-to-live`
   * (the iOS edge swipe, a system back the screen did not see): leaving is always `live-tapped`, so
   * the image is closed and its working copy deleted (FR-009, FR-022). The route is already going,
   * so the exit handler is dropped first and no second navigation is issued. After `exit-to-live`
   * the session is already closed and this does nothing.
   */
  routeRemoved(): void {
    const state = this.store.getState();
    if (state.phase === 'closed' && state.image === null && state.pendingAcquire === null) return;
    this.exit = null;
    this.dispatch({ type: 'live-tapped' });
  }

  readonly dispatch = (event: StillEvent): void => {
    const { before, after, effects } = this.store.apply(event);
    let metricsChanged = false;
    if (event.type === 'prepared' && after.image === event.image && before.image !== event.image) {
      this.metrics.imageShown();
      metricsChanged = true;
    }
    if ((event.type === 'gesture-ended' || event.type === 'viewport-set') && after.image !== null) {
      this.metrics.gestureEnded();
      metricsChanged = true;
    }
    if (event.type === 'classified' && before.classifying && !after.classifying && event.seq === after.latestSeq) {
      this.appliedSeqValue = event.seq;
      this.metrics.resultApplied();
      metricsChanged = true;
    }
    for (const effect of effects) this.run(effect);
    if (metricsChanged) this.store.notify();
  };

  private run(effect: StillEffect): void {
    switch (effect.type) {
      case 'acquire':
        this.acquire(effect.token, effect.kind);
        return;
      case 'prepare':
        this.prepare(effect.token, effect.uri);
        return;
      case 'open-image':
        this.handles.set(effect.image.path, openImage(effect.image.path));
        return;
      case 'close-image':
        this.close(effect.image);
        return;
      case 'delete-file':
        deleteFile(effect.path);
        return;
      case 'classify':
        this.metrics.requestIssued();
        this.queue = this.queue.then(() => this.classify(effect.request));
        return;
      case 'announce':
        announce(this.gate.offerOneOff(effect.text));
        return;
      case 'exit-to-live':
        this.exit?.();
        return;
    }
  }

  private acquire(token: number, kind: ImageSourceKind): void {
    this.env.imageSource.acquire(imageRequest(kind)).then(
      (result) => {
        if (result.type === 'image') {
          this.origins.set(token, result.origin);
          this.metrics.pickConfirmed();
        }
        this.dispatch({ type: 'acquire-finished', token, result });
      },
      (error: unknown) => {
        // 008 FR-024: the user sees still.openFailed; the detail goes to the local log only.
        logDeveloperDetail('still', error);
        this.dispatch({ type: 'acquire-finished', token, result: { type: 'error', reason: 'failed', message: error instanceof Error ? error.message : String(error) } });
      },
    );
  }

  private prepare(token: number, uri: string): void {
    const path = workingCopyPath(token);
    const origin = this.origins.get(token) ?? 'library';
    this.origins.delete(token);
    prepareImage(uri, path, { maxSide: WORKING_MAX_SIDE, fill: STILL_FILL, quality: WORKING_JPEG_QUALITY })
      .then(
        (prepared) => {
          if (!validPreparedSize(prepared.width, prepared.height)) {
            deleteFile(path);
            this.dispatch({ type: 'prepare-failed', token });
            return;
          }
          const image: StillImage = { token, path, width: prepared.width, height: prepared.height, origin };
          this.dispatch({ type: 'prepared', token, image });
        },
        (error: unknown) => {
          logDeveloperDetail('still', error);
          this.dispatch({ type: 'prepare-failed', token });
        },
      )
      .finally(() => {
        // The picker's (or the scripted source's) copy is no longer needed; a user's original is never touched (FR-021).
        if (isAppCacheUri(uri, cacheRootUri())) deleteFile(uri);
      });
  }

  private close(image: StillImage): void {
    const handle = this.handles.get(image.path);
    this.handles.delete(image.path);
    handle?.then((h) => closeImage(h)).catch(() => undefined);
  }

  private async classify(request: StillRequest): Promise<void> {
    const current = () => this.store.getState().latestSeq === request.seq;
    if (!current()) return;
    let outcome: StillOutcome;
    try {
      const handle = this.handles.get(request.image.path);
      if (!handle) throw new Error('the image is not open');
      const frame = await renderStillFrame(await handle, request.image, request.viewSize, request.viewport, request.pixelRatio, request.seq, this.env.now);
      if (!current()) return;
      const { services, locale, messages } = this.env;
      const classifier = findClassifier(services.catalogue, request.classifierId) ?? services.catalogue[0];
      if (!classifier) throw new Error('The classifier catalogue is empty');
      const genderedLocale = this.env.genderedLocale ?? isGenderedLocale(locale);
      await services.models.ensure(modelsToLoad(classifier, genderedLocale));
      const detectFaces = services.createDetector(this.env.settings.get().performanceMode);
      outcome = await classifyStill(frame, classifier, { detectFaces, classify: services.models.classify }, { messages, locale, genderedLocale });
    } catch (error) {
      logDeveloperDetail('still', error);
      outcome = { type: 'failed' };
    }
    this.dispatch({ type: 'classified', seq: request.seq, outcome, announcement: stillAnnouncement(outcome, this.env.messages) });
  }
}

let shared: StillController | null = null;

/** The process-wide controller, made from the first environment that asks (research §6). */
export function getStillController(create: () => StillController): StillController {
  shared ??= create();
  return shared;
}

/** Tests only: forget the process-wide controller. */
export function resetStillController(): void {
  shared = null;
}

export type PermissionOverlayMode = 'explain' | 'requesting' | 'denied' | 'permanently-denied';

export interface StillSession {
  readonly state: StillState;
  readonly view: StillView;
  readonly picker: readonly PickerEntry[];
  readonly bottomBar: ReturnType<typeof stillBottomBarEntries>;
  readonly premiumRequests: number;
  readonly permissionMode: PermissionOverlayMode;
  readonly controls: StillControlsProps;
  readonly dispatch: (event: StillEvent) => void;
  readonly choose: (classifierId: string) => void;
  readonly takePicture: () => void;
  readonly gallery: () => void;
  readonly continueToPrompt: () => void;
  readonly askAgain: () => void;
  readonly openSettings: () => void;
  /** The overlay settings (box and text colour, box width, font scale): read on every focus and change (US4 AC3, FR-010). */
  readonly settings: LiveSettings;
}

const overlayMode = (status: PermissionStatus): PermissionOverlayMode => (status === 'not-asked' || status === 'granted' ? 'explain' : status);

/**
 * Binds a mounted still screen to the controller: the first focus of a fresh session acquires from
 * `source`; a re-mount with an image held only re-attaches (US5, FR-019).
 */
/** Subscribes to the route's removal (navigation `removed`); returns the unsubscribe. */
export type RemovalSubscription = (onRemoved: () => void) => () => void;

export function useStillSession(
  controller: StillController,
  source: ImageSourceKind | null,
  onExit: () => void,
  focused = true,
  subscribeRemoval?: RemovalSubscription,
): StillSession {
  const env = controller.env;
  const { services, messages } = env;
  const snapshot: StillSnapshot = useSyncExternalStore(controller.store.subscribe, controller.store.getSnapshot);
  const state = snapshot.state;
  const dispatch = controller.dispatch;

  useEffect(() => {
    controller.setExitHandler(onExit);
    return () => controller.setExitHandler(null);
  }, [controller, onExit]);

  // Every way of leaving goes through live-tapped (FR-009, FR-022): a removal the screen did not
  // start (the iOS edge swipe) discards the image too, so the next visit acquires afresh.
  useEffect(() => subscribeRemoval?.(() => controller.routeRemoved()), [controller, subscribeRemoval]);

  // The shared selection (FR-018): the current one first, then every change.
  useEffect(() => {
    const off = services.selection.subscribe((id) => dispatch({ type: 'classifier-changed', classifierId: id }));
    let cancelled = false;
    void services.startSelection().then(() => {
      if (!cancelled) dispatch({ type: 'classifier-changed', classifierId: services.selection.selectedId });
    });
    dispatch({ type: 'classifier-changed', classifierId: services.selection.selectedId });
    return () => {
      cancelled = true;
      off();
    };
  }, [services, dispatch]);

  // Every focus (the first included) reports the settings snapshot: a return from Settings, or a
  // changed snapshot, re-classifies (research §9, A-16; US4 AC2, AC3).
  useEffect(() => {
    if (focused) dispatch({ type: 'focus-returned', settingsKey: SETTINGS_KEY(env) });
  }, [focused, dispatch, env]);

  // The overlay is drawn with the current settings: read again on every focus (a return from
  // Settings) and on every change, as the live screen does (US4 AC3, FR-010, FR-017).
  // A focus change adjusts state during render (React's pattern for a changed prop), as 002 does.
  const [settings, setSettings] = useState<LiveSettings>(() => env.settings.get());
  const [settingsFocused, setSettingsFocused] = useState(focused);
  if (settingsFocused !== focused) {
    setSettingsFocused(focused);
    if (focused) setSettings(env.settings.get());
  }
  useEffect(() => env.settings.subscribe(() => setSettings(env.settings.get())), [env]);

  // A fresh session acquires once; an image already held is shown as is.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const current = controller.store.getState();
    if (source !== null && current.image === null && current.pendingAcquire === null) dispatch({ type: 'acquire-requested', kind: source });
  }, [controller, dispatch, source]);

  const [cameras, setCameras] = useState<CameraSet | 'unknown'>('unknown');
  useEffect(() => {
    let cancelled = false;
    env.detectCameras().then(
      (set) => !cancelled && setCameras(set),
      () => !cancelled && setCameras({ front: false, back: false }),
    );
    return () => {
      cancelled = true;
    };
  }, [env]);

  // Camera permission for Take Picture (002's adapter and screens, A-12).
  const asked = useRef(env.permissions.previouslyRefused === true);
  const lastAnswer = useRef<'granted' | 'refused' | null>(env.permissions.previouslyRefused === true ? 'refused' : null);
  const [requesting, setRequesting] = useState(false);
  const [permission, setPermission] = useState<PermissionStatus>(() => {
    const refused = env.permissions.previouslyRefused === true;
    return mapPermission(env.permissions.status(), refused, refused ? 'refused' : null);
  });
  const readPermission = useCallback(() => {
    const status = mapPermission(env.permissions.status(), asked.current, lastAnswer.current);
    setPermission(status);
    return status;
  }, [env]);
  const takePicture = useCallback(() => dispatch({ type: 'take-picture-tapped', permission: readPermission() }), [dispatch, readPermission]);
  const gallery = useCallback(() => dispatch({ type: 'acquire-requested', kind: 'library' }), [dispatch]);
  const request = useCallback(() => {
    setRequesting(true);
    const answered = (granted: boolean) => {
      setRequesting(false);
      asked.current = true;
      lastAnswer.current = granted ? 'granted' : 'refused';
      const status = readPermission();
      if (status === 'granted') dispatch({ type: 'permission-granted' });
    };
    env.permissions.request().then(answered, () => answered(false));
  }, [env, dispatch, readPermission]);
  const openSettings = useCallback(() => {
    void env.permissions.openSettings();
  }, [env]);

  const choose = useCallback(
    (classifierId: string) => {
      const { openedPremium } = services.choose(classifierId);
      if (openedPremium) dispatch({ type: 'opened', route: 'premium' });
    },
    [services, dispatch],
  );

  const premiumRequests = useSyncExternalStore(services.premiumRequests.subscribe, services.premiumRequests.get);
  const entitlementVersion = useSyncExternalStore(
    useCallback((listener: () => void) => services.entitlements.subscribe(listener), [services.entitlements]),
    useCallback(() => services.catalogue.map((c) => (services.entitlements.isLocked(c.id) ? '1' : '0')).join(''), [services]),
  );
  const picker = useMemo(
    () => pickerEntries(services.catalogue, services.entitlements, state.classifierId, messages),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entitlementVersion changes when isLocked does
    [services, state.classifierId, messages, entitlementVersion],
  );
  const view = useMemo(() => stillView(state, messages), [state, messages]);
  const bottomBar = useMemo(() => stillBottomBarEntries(cameras, env.built), [cameras, env.built]);
  const onViewport = useCallback((viewport: Viewport) => dispatch({ type: 'viewport-set', viewport }), [dispatch]);

  const source$ = env.imageSource;
  const controls: StillControlsProps = {
    state,
    view,
    requests: source$.requests ? { ...source$.requests } : null,
    libraryWrites: source$.libraryWrites ?? 0,
    missingFixtures: source$.missingFixtures ?? 0,
    appliedSeq: controller.appliedSeq,
    metrics: controller.metrics.snapshot(),
    premiumRequests,
    presets: env.presets,
    onViewport,
  };

  return {
    state,
    view,
    picker,
    bottomBar,
    premiumRequests,
    permissionMode: requesting ? 'requesting' : overlayMode(permission),
    controls,
    dispatch,
    choose,
    takePicture,
    gallery,
    continueToPrompt: request,
    askAgain: request,
    openSettings,
    settings,
  };
}
