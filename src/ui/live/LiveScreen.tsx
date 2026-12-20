// FaceBreak's live camera screen, the launcher screen (contracts/live-screen.md). A thin adapter:
// every decision comes from the core (liveScreenReducer, LivePipeline, AnnouncementGate).
// 005: Share composes the frame whose result is displayed at the tap (contracts/share-ui.md § Live
// screen; FR-005, FR-006, FR-008); the share sheet's pause keeps the averaging window (A-13).
import type { ImageSourceKind, InteractionKind, Size } from "@facebreak/core";
import {
  framingLines,
  isMirrored,
  liveShareControl,
  liveShareSnapshot,
  topBarEntries,
} from "@facebreak/core";
import { useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import { PixelRatio, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LtrLayer } from "../common/LtrLayer";
import { FrameSourceErrorScreen } from "../FrameSourceErrorScreen";
import { PremiumIndicator } from "../premium/PremiumIndicator";
import {
  PremiumNoticeBanner,
  useNoticeSource,
} from "../premium/PremiumNoticeBanner";
import { SettingsButton } from "../settings/SettingsButton";
import { NO_SHARE } from "../share/share-environment";
import { ShareFailedBanner } from "../share/ShareFailedBanner";
import { useShare } from "../share/use-share";
import { BottomBar } from "./BottomBar";
import { ClassifierPicker } from "./ClassifierPicker";
import { FaceBoxOverlay } from "./FaceBoxOverlay";
import { MessageScreen } from "./MessageScreen";
import { PermissionScreens } from "./PermissionScreens";
import { ResultText } from "./ResultText";
import { useAnnouncements } from "./use-announcements";
import type { LiveEnvironment } from "./use-live-session";
import { isFixtureError, useLiveSession } from "./use-live-session";

export interface LiveScreenProps {
  readonly env: LiveEnvironment;
  /** False while another screen covers this one (FR-036). */
  readonly focused?: boolean;
  /** 004: Gallery and Take Picture open the still screen (`/still?source=library|camera`). */
  readonly onOpenStill?: (source: ImageSourceKind) => void;
  /** 007: the gear opens Settings (FR-001, A-26). */
  readonly onOpenSettings?: () => void;
}

export function LiveScreen({
  env,
  focused = true,
  onOpenStill,
  onOpenSettings,
}: LiveScreenProps) {
  const session = useLiveSession(env, focused);
  const [previewSize, setPreviewSize] = useState<Size | null>(null);
  const { mode, view, state, settings, messages } = {
    ...session,
    messages: env.messages,
  };
  const cameraShown = mode === "live" || mode === "analysis-unavailable";
  useAnnouncements(view, {
    sessionKey: session.sessionKey,
    enabled: cameraShown,
  });
  // 003 FR-029 to FR-031: the framing follows the shown lines (they are cleared on a classifier change).
  const framing = framingLines(session.classifier.id, view.lines.length).map(
    (key) => ({ key, text: messages(key) }),
  );
  const shareEnv = env.share ?? NO_SHARE;
  const sharing = useShare({
    composer: shareEnv.composer,
    target: shareEnv.target,
    files: shareEnv.files,
    interactions: shareEnv.interactions,
    messages,
    onSheetChange: session.shareSheet,
  });
  // 006 A-17: premium notices (lost, pending failed) while this screen is in front.
  const notices = useNoticeSource(env.services);
  // 007 contracts/review.md § Wiring: taps reported to the review streak (FR-071).
  const review = env.services?.review;
  const shareControl = liveShareControl({
    built: env.built,
    mode,
    cameraRunning: cameraShown,
    view,
    busy: sharing.busy,
  });

  if (isFixtureError(state.sourceError) && state.sourceError)
    return <FrameSourceErrorScreen error={state.sourceError} />;

  // US6: layout only; rotation re-maps the box and never restarts the session (FR-035).
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setPreviewSize((previous) =>
      previous && previous.width === width && previous.height === height
        ? previous
        : { width, height },
    );
  };

  // The snapshot is built here, at the tap, from the view state rendered now (FR-005, FR-006).
  const onShare = () => {
    shareEnv.noteTap?.(view.frame?.sequence ?? null);
    sharing.share(
      liveShareSnapshot(view, {
        viewSize: previewSize,
        pixelRatio: PixelRatio.get(),
        classifier: session.classifier,
        messages,
        settings,
        direction: env.direction ?? "ltr",
        lens: state.lens,
        mode,
      }),
    );
  };

  let content: React.ReactNode = null;
  if (mode === "no-camera") {
    content = (
      <MessageScreen testID="no-camera" message={messages("camera.none")} />
    );
  } else if (
    mode === "explain" ||
    mode === "requesting" ||
    mode === "denied" ||
    mode === "permanently-denied"
  ) {
    content = (
      <PermissionScreens
        mode={mode}
        requestingFromExplanation={
          session.requestingFromExplanation || state.permission === "not-asked"
        }
        galleryBuilt={env.built.has("gallery")}
        messages={messages}
        onContinue={session.continueToPrompt}
        onAskAgain={session.askAgain}
        onOpenSettings={session.openSettings}
      />
    );
  } else if (mode === "camera-unavailable") {
    content = (
      <MessageScreen
        testID="camera-unavailable"
        message={messages("camera.unavailable")}
        action={{
          testID: "camera-retry",
          label: messages("common.tryAgain"),
          onPress: () => {
            review?.interaction("retry");
            session.retry();
          },
        }}
      />
    );
  } else if (cameraShown && session.source && state.lens) {
    content = (
      <>
        {/* 008 FR-019: the preview and its face box never mirror in a right-to-left language. */}
        <LtrLayer testID="live-image-layer">
          {env.renderPreview({
            source: session.source,
            lens: state.lens,
            mirrored: isMirrored(state.lens),
            onError: session.sourceFailed,
          })}
          <FaceBoxOverlay
            box={view.box}
            frameSize={view.frameSize}
            viewSize={previewSize}
            lens={state.lens}
            color={settings.boxColor}
            widthPt={settings.boxWidthPt}
          />
        </LtrLayer>
        {mode !== "analysis-unavailable" && (
          // "Analysis unavailable" replaces the result (spec Edge Cases "Inference fails").
          <ResultText
            lines={view.lines}
            accessibleText={view.accessibleText}
            textColor={settings.textColor}
            fontScale={settings.fontScale}
            availableWidth={previewSize?.width ?? 0}
            availableHeight={previewSize?.height ?? 0}
            framing={framing}
          />
        )}
        {view.noFace && (
          // FR-025: nothing is drawn for no face; screen readers get this visually empty element.
          <View
            testID="no-face"
            accessible
            accessibilityLabel={view.accessibleText}
            style={styles.noFace}
          />
        )}
        {mode === "analysis-unavailable" && (
          <View style={styles.banner}>
            <Text testID="analysis-unavailable" style={styles.bannerText}>
              {messages("analysis.unavailable")}
            </Text>
            <Pressable
              testID="analysis-retry"
              accessibilityRole="button"
              accessibilityLabel={messages("common.tryAgain")}
              onPress={() => {
                review?.interaction("retry");
                session.retry();
              }}
              style={styles.bannerButton}
            >
              <Text style={styles.bannerButtonText}>
                {messages("common.tryAgain")}
              </Text>
            </Pressable>
          </View>
        )}
      </>
    );
  }

  const topBar = topBarEntries(env.built);
  const showIndicator = topBar.some(
    (entry) => entry.id === "premium-status" && entry.visible,
  );
  const showSettings =
    onOpenSettings !== undefined &&
    topBar.some((entry) => entry.id === "settings" && entry.visible);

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
      testID="main-screen"
      style={styles.root}
      edges={["top", "bottom", "left", "right"]}
    >
      <View testID="live-preview" style={styles.preview} onLayout={onLayout}>
        {content}
        <ShareFailedBanner notice={sharing.failedNotice} messages={messages} />
        <PremiumNoticeBanner
          source={notices}
          focused={focused}
          messages={messages}
        />
        <View style={styles.diagnostics} pointerEvents="none">
          {env.renderDiagnostics({
            sourceId: session.source?.id ?? env.sourceId,
            frameCount: session.frameCount,
            lens: state.lens,
            premiumRequests: session.premiumRequests,
            metrics: view.metrics,
            settings,
          })}
        </View>
        {env.renderTestControls && (
          <View style={styles.testControls} pointerEvents="box-none">
            {env.renderTestControls()}
          </View>
        )}
        {showIndicator && env.premiumStatus && (
          // 006 FR-020, 002 FR-033: the top start corner, in portrait and landscape.
          <View testID="top-bar" style={styles.topBar} pointerEvents="box-none">
            <PremiumIndicator
              source={env.premiumStatus}
              messages={messages}
              onPress={() => {
                review?.interaction("premium");
                env.openPremium?.();
              }}
            />
          </View>
        )}
        {showSettings && (
          // 007 A-26: the top end corner, in portrait and landscape.
          <View
            testID="top-bar-end"
            style={styles.topBarEnd}
            pointerEvents="box-none"
          >
            <SettingsButton
              messages={messages}
              onPress={() => {
                review?.interaction("settings");
                onOpenSettings?.();
              }}
            />
          </View>
        )}
      </View>
      <BottomBar
        entries={session.bottomBar}
        picker={picker}
        lens={state.lens}
        messages={messages}
        onSwitchLens={session.switchLens}
        actions={
          onOpenStill
            ? {
                gallery: () => onOpenStill("library"),
                "take-picture": () => onOpenStill("camera"),
                share: onShare,
              }
            : { share: onShare }
        }
        controls={{
          share: { enabled: shareControl.enabled, busy: shareControl.busy },
        }}
        {...(review
          ? {
              onInteraction: (kind: InteractionKind) =>
                review.interaction(kind),
            }
          : {})}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  preview: { flex: 1, overflow: "hidden", backgroundColor: "#000000" },
  diagnostics: { position: "absolute", top: 0, start: 0, end: 0 },
  testControls: { position: "absolute", top: 56, end: 0, maxWidth: "75%" },
  topBar: { position: "absolute", top: 8, start: 8 },
  topBarEnd: { position: "absolute", top: 8, end: 8 },
  noFace: { position: "absolute", top: 0, start: 0, width: 1, height: 1 },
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
  bannerText: { color: "#FFFFFF", fontSize: 17, textAlign: "center" },
  bannerButton: {
    marginTop: 8,
    minHeight: 44,
    minWidth: 120,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  bannerButtonText: { color: "#000000", fontSize: 16, fontWeight: "600" },
});
