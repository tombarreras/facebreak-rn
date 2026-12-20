// The still-image screen (004 contracts/still-screen.md): a thin adapter over the core's
// stillReducer / stillView, with 002's layout, bottom bar, result text, face box and permission
// screens. Every decision (when to acquire, classify, delete, leave) comes from the core.
// 005: Share composes the displayed view (contracts/share-ui.md § Still screen); it never changes
// the viewport, classifier, result or awayRoute and never re-classifies (FR-009).
import type {
  ImageSourceKind,
  InteractionKind,
  Rect,
  Size,
  Viewport,
} from "@facebreak/core";
import {
  findClassifier,
  framingLines,
  frameBoxToView,
  stillShareControl,
  stillShareSnapshot,
  topBarEntries,
} from "@facebreak/core";
import { useCallback, useEffect } from "react";
import type { LayoutChangeEvent } from "react-native";
import {
  ActivityIndicator,
  BackHandler,
  PixelRatio,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BottomBar } from "../live/BottomBar";
import { ClassifierPicker } from "../live/ClassifierPicker";
import { LtrLayer } from "../common/LtrLayer";
import { FaceBoxOverlay } from "../live/FaceBoxOverlay";
import { PermissionScreens } from "../live/PermissionScreens";
import { ResultText } from "../live/ResultText";
import { NO_SHARE } from "../share/share-environment";
import {
  PremiumNoticeBanner,
  useNoticeSource,
} from "../premium/PremiumNoticeBanner";
import { SettingsButton } from "../settings/SettingsButton";
import { ShareFailedBanner } from "../share/ShareFailedBanner";
import { useShare } from "../share/use-share";
import { StillImageView } from "./StillImageView";
import type { RemovalSubscription, StillController } from "./use-still-session";
import { useStillSession } from "./use-still-session";

export interface StillScreenProps {
  readonly controller: StillController;
  /** The route's `source`: acquired on the first focus of a fresh session. */
  readonly source: ImageSourceKind | null;
  /** Back to the live screen (`exit-to-live`). */
  readonly onExit: () => void;
  /** False while another screen covers this one. */
  readonly focused?: boolean;
  /** The route's removal (navigation `removed`): leaving any way discards the image (FR-009). */
  readonly subscribeRemoval?: RemovalSubscription;
  /** 007: the gear opens Settings (FR-001, A-26); the return re-classifies (004 §9). */
  readonly onOpenSettings?: () => void;
}

/** The still frame's box in view points: the frame is the view scaled (renderPlan), so this is a scale. */
const stillBoxToView = (box: Rect, frameSize: Size, view: Size): Rect | null =>
  frameBoxToView(
    box,
    { frameWidth: frameSize.width, frameHeight: frameSize.height },
    view,
  );

export function StillScreen({
  controller,
  source,
  onExit,
  focused = true,
  subscribeRemoval,
  onOpenSettings,
}: StillScreenProps) {
  const session = useStillSession(
    controller,
    source,
    onExit,
    focused,
    subscribeRemoval,
  );
  const { env } = controller;
  const { messages } = env;
  const { state, view, dispatch, settings } = session;
  const viewSize = state.viewSize;
  // 006 A-17: premium notices (lost, pending failed) while this screen is in front.
  const notices = useNoticeSource(env.services);

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      dispatch({
        type: "view-resized",
        size: { width, height },
        pixelRatio: PixelRatio.get(),
      });
    },
    [dispatch],
  );

  // Android back = Live (contracts/still-screen.md § Lifecycle), only while this route is focused:
  // a screen pushed over /still must get its own back press (T093).
  useEffect(() => {
    if (!focused) return undefined;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        dispatch({ type: "live-tapped" });
        return true;
      },
    );
    return () => subscription.remove();
  }, [dispatch, focused]);

  // 007 contracts/review.md § Wiring: taps and gestures reported to the review streak (FR-071).
  const review = env.services.review;
  const onGestureStart = useCallback(
    () => dispatch({ type: "gesture-started" }),
    [dispatch],
  );
  const onGestureEnd = useCallback(
    (viewport: Viewport) => {
      review.interaction("zoomPan");
      dispatch({ type: "gesture-ended", viewport });
    },
    [dispatch, review],
  );
  /** A tap on a control: reported, then dispatched. */
  const tap = (kind: InteractionKind, run: () => void) => () => {
    review.interaction(kind);
    run();
  };
  const framing = framingLines(state.classifierId, view.lines.length).map(
    (key) => ({ key, text: messages(key) }),
  );
  const shareEnv = env.share ?? NO_SHARE;
  const sharing = useShare({
    composer: shareEnv.composer,
    target: shareEnv.target,
    files: shareEnv.files,
    interactions: shareEnv.interactions,
    messages,
  });
  const shareControl = stillShareControl({
    built: env.built,
    state,
    view,
    busy: sharing.busy,
  });
  // The snapshot is built here, at the tap, from what is displayed (FR-005, FR-007).
  const onShare = () => {
    const classifier = findClassifier(
      env.services.catalogue,
      state.classifierId,
    );
    shareEnv.noteTap?.(null);
    sharing.share(
      classifier
        ? stillShareSnapshot(state, view, {
            viewSize,
            pixelRatio: PixelRatio.get(),
            classifier,
            messages,
            settings,
            direction: env.direction ?? "ltr",
          })
        : null,
    );
  };
  const showSettings =
    onOpenSettings !== undefined &&
    topBarEntries(env.built).some(
      (entry) => entry.id === "settings" && entry.visible,
    );
  // 004 §9: `opened` before navigating, so the return from Settings re-classifies when needed.
  const openSettings = () => {
    review.interaction("settings");
    dispatch({ type: "opened", route: "settings" });
    onOpenSettings?.();
  };
  const picker = (
    <ClassifierPicker
      entries={session.picker}
      label={messages("picker.label")}
      hint={messages("picker.hint")}
      onChoose={session.choose}
    />
  );

  return (
    <SafeAreaView
      testID="still-screen"
      style={styles.root}
      edges={["top", "bottom", "left", "right"]}
    >
      <View testID="still-image-area" style={styles.area} onLayout={onLayout}>
        {/* 008 FR-019: the image and its face box never mirror in a right-to-left language. */}
        <LtrLayer testID="still-image-layer">
          {view.image && viewSize && (
            <StillImageView
              image={view.image}
              viewSize={viewSize}
              viewport={view.viewport}
              onGestureStart={onGestureStart}
              onGestureEnd={onGestureEnd}
            />
          )}
          {view.box && (
            <FaceBoxOverlay
              testID="still-face-box"
              box={view.box.rect}
              frameSize={view.box.frameSize}
              viewSize={viewSize}
              lens={null}
              color={settings.boxColor}
              widthPt={settings.boxWidthPt}
              toView={stillBoxToView}
            />
          )}
        </LtrLayer>
        <ResultText
          testID="still-result"
          lines={view.lines}
          accessibleText={view.accessibleText}
          textColor={settings.textColor}
          fontScale={settings.fontScale}
          availableWidth={viewSize?.width ?? 0}
          availableHeight={viewSize?.height ?? 0}
          framing={framing}
        />
        {view.noFace !== null && (
          // Spec difference 3 (FR-012): the still screen says so in the result position.
          <View style={styles.resultPosition} pointerEvents="none">
            <Text
              testID="still-no-face"
              accessible
              accessibilityRole="text"
              accessibilityLabel={view.noFace}
              style={styles.noFace}
            >
              {view.noFace}
            </Text>
          </View>
        )}
        {view.analysisUnavailable && (
          <View style={styles.banner} accessibilityLiveRegion="polite">
            <Text testID="still-analysis-unavailable" style={styles.bannerText}>
              {messages("analysis.unavailable")}
            </Text>
            <Pressable
              testID="still-analysis-retry"
              accessibilityRole="button"
              accessibilityLabel={messages("common.tryAgain")}
              onPress={tap("retry", () => dispatch({ type: "retry-tapped" }))}
              style={styles.bannerButton}
            >
              <Text style={styles.bannerButtonText}>
                {messages("common.tryAgain")}
              </Text>
            </Pressable>
          </View>
        )}
        {view.loading && (
          <View
            testID="still-loading"
            style={styles.centred}
            accessibilityLiveRegion="polite"
          >
            <ActivityIndicator size="large" color="#FFFFFF" />
            <Text style={styles.bannerText}>{messages("still.loading")}</Text>
            <Pressable
              testID="still-loading-cancel"
              accessibilityRole="button"
              accessibilityLabel={messages("still.cancel")}
              onPress={tap("button", () =>
                dispatch({ type: "loading-cancelled" }),
              )}
              style={styles.bannerButton}
            >
              <Text style={styles.bannerButtonText}>
                {messages("still.cancel")}
              </Text>
            </Pressable>
          </View>
        )}
        {view.openFailed === "panel" && (
          <View
            testID="still-open-failed"
            style={styles.centred}
            accessibilityLiveRegion="polite"
          >
            <Text style={styles.bannerText}>
              {messages("still.openFailed")}
            </Text>
            <Pressable
              testID="still-open-failed-ok"
              accessibilityRole="button"
              accessibilityLabel={messages("common.ok")}
              onPress={tap("button", () =>
                dispatch({ type: "open-failed-dismissed" }),
              )}
              style={styles.bannerButton}
            >
              <Text style={styles.bannerButtonText}>
                {messages("common.ok")}
              </Text>
            </Pressable>
          </View>
        )}
        {view.openFailed === "banner" && (
          <Pressable
            testID="still-open-failed"
            accessibilityRole="button"
            accessibilityLabel={messages("still.openFailed")}
            accessibilityLiveRegion="polite"
            onPress={tap("button", () =>
              dispatch({ type: "open-failed-dismissed" }),
            )}
            style={styles.banner}
          >
            <Text style={styles.bannerText}>
              {messages("still.openFailed")}
            </Text>
          </Pressable>
        )}
        {view.permissionOverlay && (
          <View style={styles.overlay}>
            <PermissionScreens
              mode={session.permissionMode}
              requestingFromExplanation={
                session.permissionMode === "explain" ||
                session.permissionMode === "requesting"
              }
              galleryBuilt={env.built.has("gallery")}
              messages={messages}
              onContinue={session.continueToPrompt}
              onAskAgain={session.askAgain}
              onOpenSettings={session.openSettings}
            />
            <Pressable
              testID="still-permission-close"
              accessibilityRole="button"
              accessibilityLabel={messages("still.permission.close")}
              onPress={tap("button", () =>
                dispatch({ type: "permission-closed" }),
              )}
              style={styles.closeButton}
            >
              <Text style={styles.bannerButtonText}>
                {messages("still.permission.close")}
              </Text>
            </Pressable>
          </View>
        )}
        <ShareFailedBanner notice={sharing.failedNotice} messages={messages} />
        <View style={styles.diagnostics}>
          {env.renderControls(session.controls)}
        </View>
        {showSettings && (
          // 007 A-26: the top end corner, as on the live screen.
          <View
            testID="top-bar-end"
            style={styles.topBarEnd}
            pointerEvents="box-none"
          >
            <SettingsButton messages={messages} onPress={openSettings} />
          </View>
        )}
        <PremiumNoticeBanner
          source={notices}
          focused={focused}
          messages={messages}
        />
      </View>
      <BottomBar
        entries={session.bottomBar}
        picker={picker}
        lens={null}
        messages={messages}
        onSwitchLens={() => undefined}
        actions={{
          live: () => dispatch({ type: "live-tapped" }),
          gallery: session.gallery,
          "take-picture": session.takePicture,
          share: onShare,
        }}
        controls={{
          share: { enabled: shareControl.enabled, busy: shareControl.busy },
        }}
        onInteraction={(kind) => review.interaction(kind)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  // #444444 behind and around the image (FR-016, FR-024: the fill the classified frame also uses).
  area: { flex: 1, overflow: "hidden", backgroundColor: "#444444" },
  // Test builds' strips stop short of the Settings gear (007), so none of their buttons is under it.
  diagnostics: { position: "absolute", top: 0, start: 0, end: 60 },
  topBarEnd: { position: "absolute", top: 8, end: 8 },
  resultPosition: {
    position: "absolute",
    start: 12,
    end: 12,
    bottom: 12,
    alignItems: "flex-start",
  },
  noFace: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "600",
    textShadowColor: "#000000",
    textShadowOffset: { width: -2, height: 2 },
    textShadowRadius: 3,
  },
  banner: {
    position: "absolute",
    top: 48,
    start: 16,
    end: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.75)",
    alignItems: "center",
  },
  centred: {
    position: "absolute",
    top: 0,
    bottom: 0,
    start: 0,
    end: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  bannerText: { color: "#FFFFFF", fontSize: 17, textAlign: "center" },
  bannerButton: {
    marginTop: 8,
    minHeight: 48,
    minWidth: 120,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  bannerButtonText: { color: "#000000", fontSize: 16, fontWeight: "600" },
  overlay: {
    position: "absolute",
    top: 0,
    bottom: 0,
    start: 0,
    end: 0,
    backgroundColor: "#000000",
  },
  closeButton: {
    position: "absolute",
    top: 16,
    end: 16,
    minHeight: 48,
    minWidth: 96,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
});
