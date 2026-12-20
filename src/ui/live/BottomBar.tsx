// The bottom bar (FR-033, FR-034; inventory §2): fixed order, hidden entries collapse, 60 dp, black.
// 002 shows the classifier picker and, with two cameras, the lens switch (A-14). 004 adds the still
// screen's `live` entry and the Gallery and Take Picture actions, each with a screen-reader label.
// 005 adds Share's label and the per-action control state (enabled, busy; contracts/share-ui.md
// § Bottom bar): a disabled entry is drawn at 40 % opacity and ignores presses (FR-003, FR-004).
import type {
  BottomBarEntry,
  InteractionKind,
  Lens,
  MessageKey,
  Messages,
} from "@facebreak/core";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

export type ActionId = "live" | "gallery" | "take-picture" | "share";

export interface ActionControl {
  readonly enabled: boolean;
  readonly busy: boolean;
}

/** Actions that are disabled unless their `controls` entry enables them (005: share). */
const DISABLED_WITHOUT_CONTROL: ReadonlySet<ActionId> = new Set(["share"]);

export const DISABLED_OPACITY = 0.4;

export interface BottomBarProps {
  readonly entries: readonly BottomBarEntry[];
  readonly picker: ReactNode;
  readonly lens: Lens | null;
  readonly messages: Messages;
  readonly onSwitchLens: () => void;
  /** Handlers of the action entries (004 live, gallery, take-picture; 005 share). */
  readonly actions?: Partial<Record<ActionId, () => void>>;
  /** Enabled and busy state of the action entries (005 share). Without an entry: enabled, except share. */
  readonly controls?: Partial<Record<ActionId, ActionControl>>;
  /** 007 FR-071: every tap is an interaction for the review streak (Share reports through 005's sink). */
  readonly onInteraction?: (kind: InteractionKind) => void;
}

/** The review interaction of each action (007 contracts/review.md § Wiring). Share is counted by 005's InteractionSink. */
const ACTION_INTERACTIONS: Readonly<
  Partial<Record<ActionId, InteractionKind>>
> = {
  live: "button",
  gallery: "gallery",
  "take-picture": "takePicture",
};

const ACTION_ICONS: Readonly<
  Record<ActionId, "videocam" | "photo-library" | "camera" | "share">
> = {
  live: "videocam",
  gallery: "photo-library",
  "take-picture": "camera",
  share: "share",
};

/** Screen-reader labels (004 contracts/still-screen.md § Bottom bar; 005 FR-004). */
const ACTION_LABELS: Readonly<Partial<Record<ActionId, MessageKey>>> = {
  live: "bar.live",
  gallery: "bar.gallery",
  "take-picture": "bar.takePicture",
  share: "bar.share",
};

export function BottomBar({
  entries,
  picker,
  lens,
  messages,
  onSwitchLens,
  actions = {},
  controls = {},
  onInteraction,
}: BottomBarProps) {
  return (
    <View testID="bottom-bar" style={styles.bar}>
      {entries
        .filter((entry) => entry.visible)
        .map((entry) => {
          if (entry.id === "classifier-picker") {
            return (
              <View key={entry.id} style={styles.slot}>
                {picker}
              </View>
            );
          }
          if (entry.id === "switch-lens") {
            return (
              <Pressable
                key={entry.id}
                testID="switch-lens"
                accessibilityRole="button"
                accessibilityLabel={messages("lens.switch")}
                accessibilityValue={{
                  text: messages(lens === "back" ? "lens.back" : "lens.front"),
                }}
                onPress={() => {
                  onInteraction?.("lensSwitch");
                  onSwitchLens();
                }}
                style={({ pressed }) => [
                  styles.icon,
                  pressed ? styles.pressed : null,
                ]}
              >
                <MaterialIcons name="cameraswitch" size={28} color="#FFFFFF" />
              </Pressable>
            );
          }
          const label = ACTION_LABELS[entry.id];
          const control = controls[entry.id];
          const enabled = control
            ? control.enabled
            : !DISABLED_WITHOUT_CONTROL.has(entry.id);
          const busy = control?.busy ?? false;
          const action = enabled ? actions[entry.id] : undefined;
          const kind = ACTION_INTERACTIONS[entry.id];
          const onPress =
            action && kind && onInteraction
              ? () => {
                  onInteraction(kind);
                  action();
                }
              : action;
          const stateful =
            control !== undefined || DISABLED_WITHOUT_CONTROL.has(entry.id);
          return (
            <Pressable
              key={entry.id}
              testID={`bar-${entry.id}`}
              accessibilityRole="button"
              {...(label !== undefined
                ? { accessibilityLabel: messages(label) }
                : {})}
              {...(stateful
                ? {
                    accessibilityState: { disabled: !enabled, busy },
                    disabled: !enabled,
                  }
                : {})}
              onPress={onPress}
              style={({ pressed }) => [
                styles.icon,
                !enabled ? styles.disabled : pressed ? styles.pressed : null,
              ]}
            >
              <MaterialIcons
                name={ACTION_ICONS[entry.id]}
                size={28}
                color="#FFFFFF"
              />
            </Pressable>
          );
        })}
    </View>
  );
}

export const BOTTOM_BAR_HEIGHT = 60;

const styles = StyleSheet.create({
  bar: {
    height: BOTTOM_BAR_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
    backgroundColor: "#000000",
  },
  slot: { minHeight: 44, justifyContent: "center" },
  icon: {
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: DISABLED_OPACITY },
});
