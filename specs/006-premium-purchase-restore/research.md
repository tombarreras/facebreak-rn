# Research: Premium Purchase & Restore

## Assumptions

Recorded during the unattended clarify stage (2026-12-19). Each is also in spec.md under
Clarifications, Session 2026-12-19.

- **A1 - App session (FR-008)**: one process launch (cold start). Not-owned answers within one
  launch count once; an owned answer resets the count. Source: native `BillingHandler`, which
  never removes premium on an empty refresh within a process lifetime.
- **A2 - Unverified owned purchase**: treated as not owned. It never grants premium, is never
  acknowledged, and counts towards the FR-008 downgrade rule. Source: native
  `refreshInAppPurchases` filters out purchases whose signature check fails.
- **A3 - Pending declined while off the Premium screen**: the "didn't go through" message is
  shown once, on the camera screen in the same way as the FR-010 downgrade message. Source: native
  shows its "payment declined" toast on whatever screen is open.
- **A4 - No cache expiry**: the cached entitlement never expires on its own; only store answers
  and revocations change it. Source: constitution (existing buyers must keep premium) and FR-007.
- **A5 - Store failure grouping (FR-016)**: "store unavailable" when purchases can't be made at
  all (billing unavailable or unsupported, restricted device, product not in storefront);
  "declined" only for an explicit payment failure; everything else is "error". Source: the
  clarify skill's recommended option (native logged these without a message).

## Delegated reviews

None in this stage.
