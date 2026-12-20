// The `/premium` route's behaviour (006 contracts/premium-ui.md § Wiring; FR-011, FR-028): opening
// the screen tells the controller (a query and a product load), with the locked classifier that
// brought the user here; leaving it selects that classifier when premium arrived during the visit.
import type { Messages } from "@facebreak/core";
import type { ReactNode } from "react";
import { useEffect } from "react";

import type { PremiumScreenSource } from "./PremiumScreen";
import { PremiumScreen } from "./PremiumScreen";

export interface PremiumVisitController {
  openScreen(requestedClassifier?: string): void;
  closeScreen(): string | null;
}

export interface PremiumRouteEnvironment {
  readonly premium: PremiumScreenSource & PremiumVisitController;
  readonly selection: { premiumGranted(id: string): string };
  readonly messages: Messages;
  readonly renderTestControls?: () => ReactNode;
  /** 007: Premium screen buttons reported to the review streak (contracts/review.md § Wiring). */
  readonly onInteraction?: () => void;
}

/** openScreen on focus, closeScreen on blur (or unmount) → premiumGranted when it returns an ID. */
export function usePremiumVisit(
  env: Pick<PremiumRouteEnvironment, "premium" | "selection">,
  from: string | undefined,
  focused: boolean,
): void {
  const { premium, selection } = env;
  useEffect(() => {
    if (!focused) return undefined;
    premium.openScreen(from);
    return () => {
      const id = premium.closeScreen();
      if (id !== null) selection.premiumGranted(id);
    };
  }, [focused, premium, selection, from]);
}

export interface PremiumRouteProps {
  readonly env: PremiumRouteEnvironment;
  /** The locked classifier that opened the screen (`/premium?from=<id>`), if any. */
  readonly from?: string;
  readonly focused: boolean;
  readonly onBack: () => void;
}

export function PremiumRoute({
  env,
  from,
  focused,
  onBack,
}: PremiumRouteProps) {
  usePremiumVisit(env, from, focused);
  return (
    <PremiumScreen
      premium={env.premium}
      messages={env.messages}
      onBack={onBack}
      {...(env.renderTestControls
        ? { renderTestControls: env.renderTestControls }
        : {})}
      {...(env.onInteraction ? { onInteraction: env.onInteraction } : {})}
    />
  );
}
