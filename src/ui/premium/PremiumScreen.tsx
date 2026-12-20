// The Premium screen (006 contracts/premium-ui.md § Premium screen; FR-021 to FR-023, FR-035). A thin
// adapter over premiumScreenView: status, description, the entertainment note, the product card,
// Purchase with its disabled reason, Restore Purchases, the outcome message and Back. Every text
// wraps (long prices, RTL); nothing is truncated.
import type {
  EntitlementState,
  Messages,
  MessageTone,
  PremiumScreenView,
} from "@facebreak/core";
import {
  CHECKING_TIMEOUT_MS,
  formatPrice,
  premiumScreenView,
} from "@facebreak/core";
import type { ReactNode } from "react";
import {
  useCallback,
  useEffect,
  useReducer,
  useSyncExternalStore,
} from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PREMIUM_ICONS } from "./PremiumIndicator";

/** The controller surface the screen reads and drives. */
export interface PremiumScreenSource {
  readonly getState: () => EntitlementState;
  readonly subscribe: (listener: () => void) => () => void;
  purchase(): void;
  restore(): void;
}

export interface PremiumScreenProps {
  readonly premium: PremiumScreenSource;
  readonly messages: Messages;
  readonly onBack: () => void;
  /** 007 FR-071: Premium screen buttons are interactions for the review streak. */
  readonly onInteraction?: () => void;
  /** Test builds: the fake store's controls; production renders nothing. */
  readonly renderTestControls?: () => ReactNode;
  readonly now?: () => number;
}

const STATUS_ICONS = {
  free: PREMIUM_ICONS.free,
  pending: PREMIUM_ICONS.pending,
  premium: PREMIUM_ICONS.premium,
  checking: PREMIUM_ICONS.free,
} as const;

/** Success styling for success and restored, neutral for canceled, error for errors (FR-016). */
export function toneStyle(tone: MessageTone): "success" | "neutral" | "error" {
  if (tone === "celebratory" || tone === "success") return "success";
  if (tone === "error") return "error";
  return "neutral";
}

function usePremiumView(
  premium: PremiumScreenSource,
  now: () => number,
): PremiumScreenView {
  const subscribe = useCallback(
    (listener: () => void) => premium.subscribe(listener),
    [premium],
  );
  const state = useSyncExternalStore(subscribe, () => premium.getState());
  // "Checking" ends 10 s after start with no answer: render again then.
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const view = premiumScreenView(state, now());
  useEffect(() => {
    if (view.status !== "checking") return undefined;
    const timer = setTimeout(
      tick,
      Math.max(0, state.startedAtMs + CHECKING_TIMEOUT_MS - now()) + 1,
    );
    return () => clearTimeout(timer);
  }, [view.status, state.startedAtMs, now]);
  return view;
}

export function PremiumScreen({
  premium,
  messages,
  onBack,
  onInteraction,
  renderTestControls,
  now = Date.now,
}: PremiumScreenProps) {
  const view = usePremiumView(premium, now);
  const message = view.message;
  // FR-035: announced once on iOS (Android reads the polite live region).
  const announceKey = message ? messages(message.key) : null;
  const announceSeq = message?.seq ?? 0;
  useEffect(() => {
    if (announceKey !== null && Platform.OS === "ios")
      AccessibilityInfo.announceForAccessibility(announceKey);
  }, [announceSeq, announceKey]);
  const tone = message ? toneStyle(message.tone) : "neutral";
  return (
    <SafeAreaView
      testID="premium-screen"
      style={styles.root}
      edges={["top", "bottom", "left", "right"]}
    >
      {/* Test builds: above the content, so it never covers a control. */}
      {renderTestControls?.()}
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {messages("premium.title")}
        </Text>
        <View testID="premium-status" style={styles.statusRow}>
          <Image
            source={STATUS_ICONS[view.status]}
            style={styles.statusIcon}
            accessibilityIgnoresInvertColors
          />
          <Text
            testID={`premium-status-${view.status}`}
            style={styles.statusText}
          >
            {messages(view.statusKey)}
          </Text>
        </View>
        <Text testID="premium-description" style={styles.body}>
          {messages(view.descriptionKey)}
        </Text>
        <Text testID="premium-entertainment" style={styles.note}>
          {messages("framing.entertainment")}
        </Text>
        <View testID="premium-product" style={styles.card}>
          <Image
            source={PREMIUM_ICONS.premium}
            style={styles.crown}
            accessibilityIgnoresInvertColors
          />
          <View style={styles.cardText}>
            <Text style={styles.productName}>
              {messages("premium.product.name")}
            </Text>
            <Text style={styles.body}>
              {messages("premium.product.description")}
            </Text>
            <Text testID="premium-price" style={styles.price}>
              {formatPrice(view.product, messages)}
            </Text>
          </View>
        </View>
        <Pressable
          testID="premium-purchase"
          accessibilityRole="button"
          accessibilityLabel={messages("premium.purchase")}
          accessibilityState={{
            disabled: !view.purchase.enabled,
            busy: view.purchase.reason === "busy",
          }}
          disabled={!view.purchase.enabled}
          onPress={() => {
            onInteraction?.();
            premium.purchase();
          }}
          style={[
            styles.button,
            styles.primary,
            !view.purchase.enabled && styles.disabled,
          ]}
        >
          <Text style={[styles.buttonText, styles.primaryText]}>
            {messages("premium.purchase")}
          </Text>
        </Pressable>
        {view.purchase.reasonKey && (
          <Text testID="premium-purchase-reason" style={styles.reason}>
            {messages(view.purchase.reasonKey)}
          </Text>
        )}
        {view.restore.visible && (
          <Pressable
            testID="premium-restore"
            accessibilityRole="button"
            accessibilityLabel={messages("premium.restore")}
            accessibilityState={{
              disabled: !view.restore.enabled,
              busy: view.restore.busy,
            }}
            disabled={!view.restore.enabled}
            onPress={() => {
              onInteraction?.();
              premium.restore();
            }}
            style={[
              styles.button,
              styles.secondary,
              !view.restore.enabled && styles.disabled,
            ]}
          >
            {view.restore.busy ? (
              <ActivityIndicator color="#1A1A1A" />
            ) : (
              <Text style={styles.buttonText}>
                {messages("premium.restore")}
              </Text>
            )}
          </Pressable>
        )}
      </ScrollView>
      {/* The message and Back stay on screen whatever the scroll position (FR-016, FR-023). */}
      <View style={styles.footer}>
        {message && (
          <View
            testID="premium-message"
            accessibilityLiveRegion="polite"
            style={[styles.message, styles[tone]]}
          >
            <Text
              testID={`premium-message-${message.id}`}
              style={styles.messageText}
            >
              {messages(message.key)}
            </Text>
          </View>
        )}
        <Pressable
          testID="premium-back"
          accessibilityRole="button"
          accessibilityLabel={messages("premium.back")}
          onPress={() => {
            onInteraction?.();
            onBack();
          }}
          style={[styles.button, styles.secondary]}
        >
          <Text style={styles.buttonText}>{messages("premium.back")}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 16, gap: 10 },
  title: { fontSize: 24, fontWeight: "700", color: "#1A1A1A" },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  statusIcon: { width: 24, height: 24 },
  statusText: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: "600",
    color: "#1A1A1A",
  },
  body: { fontSize: 16, color: "#1A1A1A" },
  note: { fontSize: 14, fontStyle: "italic", color: "#555555" },
  card: {
    flexDirection: "row",
    gap: 12,
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#F4F0FA",
  },
  crown: { width: 48, height: 48 },
  cardText: { flex: 1, gap: 6 },
  productName: { fontSize: 18, fontWeight: "700", color: "#1A1A1A" },
  price: { fontSize: 18, fontWeight: "600", color: "#1A1A1A" },
  button: {
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { backgroundColor: "#5B2A86" },
  primaryText: { color: "#FFFFFF" },
  secondary: { backgroundColor: "#E6E1EC" },
  disabled: { opacity: 0.45 },
  buttonText: {
    fontSize: 17,
    fontWeight: "600",
    color: "#1A1A1A",
    textAlign: "center",
  },
  reason: { fontSize: 14, color: "#555555", textAlign: "center" },
  message: { padding: 14, borderRadius: 12 },
  success: { backgroundColor: "#DFF3E2" },
  neutral: { backgroundColor: "#ECECEC" },
  error: { backgroundColor: "#FBE0E0" },
  messageText: { fontSize: 16, color: "#1A1A1A" },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#D0CCD6",
  },
});
