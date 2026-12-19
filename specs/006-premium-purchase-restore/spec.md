# Feature Specification: Premium Purchase & Restore

**Feature Branch**: `006-premium-purchase-restore`

**Created**: 2026-11-25

**Status**: Draft

**Input**: User description: "The one-time non-consumable `premium` product on Google Play and the
App Store, which unlocks Ancestry and Character Flaws. Entitlement rules in the pure core, the
free/premium/pending status indicator, the Premium screen, locked-classifier selection, every
purchase outcome, acknowledgement, pending purchases, refunds and revocations. Existing Play
buyers are restored automatically on first launch. Improvements over native: an on-device
entitlement cache, an explicit Restore Purchases control, a verification approach with no secrets
in the repository, and iOS Family Sharing and Ask to Buy. Everything is scriptable through a fake
store in test builds."

## Overview

FaceBreak sells one thing: a one-time "premium" unlock, product ID `premium`, that opens the two
premium classifiers, **Ancestry** and **Character Flaws**. Nothing else is gated. There are no ads
to remove, because the constitution retired ads.

The Android rewrite ships as an update to the existing Play listing. People who paid for premium
in the native app (versionCode 54 or earlier) MUST still be premium the first time they open the
new app, without doing anything. The native app kept entitlement in memory only, so there is
nothing on the device to migrate. The store itself is the source of truth for that first restore.

This feature covers:
- the entitlement rules (pure core)
- the status indicator
- the Premium screen
- the locked-classifier gate
- the purchase, pending, restore, acknowledgement and revocation flows
- the fake store that makes all of the above testable without real billing

The tools named here (Jest, Maestro) are fixed by the constitution. They are not design choices
made in this spec.

**Out of scope, owned elsewhere:**
- the classifier picker and the live camera screen layout where the status indicator sits (002)
- the classifiers themselves and their results (003)
- the still-image screen (004)
- share (005)
- the Settings row that links to the Premium screen (007)
- translating this feature's strings (008)

### Native behaviour being matched

From `specs/native-app-inventory.md` §5, and §1 and §2 for the gate:

- Play Billing one-time INAPP product `premium`, with pending purchases supported.
- Three entry points: the free / premium / pending status icon, choosing a locked classifier,
  and Settings > Premium Status.
- Premium screen:
  - a status line: "You are using the Free version" / "…Premium version" / "Your Premium
    purchase is pending"
  - a humorous description line
  - a product card with a crown, the title, the description and "<price> (<currency>)", or
    "Unavailable"
  - a "Purchase Premium!" button, disabled when premium, when pending, or when there are no
    product details
  - a "Back" button
- Outcome toasts: purchased (with the order ID), pending, canceled, invalid signature, payment
  declined.
- Purchases are acknowledged, and signatures are checked against an RSA public key from
  `local.properties`.
- Purchases are queried at launch, on resume while free, when the Premium screen opens, and
  every 60 s while a purchase is pending or the last query failed.
- Within a session, an empty refresh never takes premium away.
- Free users see the locked classifiers with a "* " prefix. Choosing one opens the Premium
  screen and keeps the current classifier.
- Debug builds only: a long-press consumes the purchase.

## Clarifications

### Session 2026-12-19

- Q: What counts as one "app session" for the two-session downgrade rule (FR-008)? → A: One
  process launch (a cold start). Resumes and repeat queries within the same launch count as that
  one session, and a session counts at most once. (answered from the native app: `BillingHandler`
  never removes premium on an empty refresh within a process lifetime)
- Q: When a store query lists `premium` as owned but the purchase fails verification, how is it
  treated? → A: As not owned: it never grants premium, is never acknowledged, and a successful
  query whose only `premium` purchase is unverified counts towards the FR-008 downgrade rule like
  an empty answer. (answered from the native app: `refreshInAppPurchases` drops purchases whose
  signature check fails before using the list)
- Q: Where does the "pending purchase didn't go through" message appear when the pending purchase
  is declined or expires while the user is not on the Premium screen? → A: On whichever screen is
  showing: on the Premium screen as its outcome message, otherwise as the same brief message the
  camera screen uses for a downgrade (FR-010). It is shown once. (answered from the native app:
  the "payment declined" toast appears whatever screen is open)
- Q: Does a cached premium or pending entitlement expire if the store can't confirm it for a long
  time? → A: No. The cache never expires on its own; only the store's answers (FR-008, FR-009) or
  a revocation change it. "Last confirmed" is kept for diagnostics and tests only. (answered from
  the constitution, Release & Migration Constraints: paying users must keep premium, and from
  FR-007)
- Q: How are store errors that are not a cancel, pending or already-owned result grouped into the
  "declined", "store unavailable" and "error" outcomes? → A: "store unavailable" when the store
  says purchases can't be made here at all (billing unavailable or not supported, purchases
  restricted on the device, product not available in this storefront); "declined" only when the
  store explicitly reports that the payment itself failed; every other failure (network, service
  disconnected or unavailable, unknown) is "error". (answered from the skill's recommended option;
  native logged all of these without a message)

## User Scenarios & Testing *(mandatory)*

Every story is tested with the **fake store** (FR-030 to FR-033) together with the **fake
camera** from 001. No story needs real billing, a store account or a physical camera. Real-store
behaviour is covered by the manual spot checks under Assumptions.

### User Story 1 - Existing buyers are premium automatically (Priority: P1)

Someone who bought premium in the native Android app installs the update. On first launch, with
no taps, the app asks the store what they own, finds `premium`, and shows them as premium:
the status indicator shows premium and Ancestry and Character Flaws are unlocked. From then on
the app remembers this on the device. A later cold start with no network still shows premium
immediately.

**Why this priority**: the constitution requires it. Getting it wrong takes away something
paying users already have, on the day they update, which is the fastest way to a wave of 1-star
reviews and a paused staged rollout.

**Independent Test**: launch a fresh test build (no cached entitlement) with the fake store
scripted to report `premium` as owned, and with the fake camera on a face fixture. Confirm the
indicator shows premium and Ancestry can be selected and runs, with no taps on any purchase or
restore control. Relaunch with the fake store scripted as unreachable and confirm it is still
premium from the first frame.

**Acceptance Scenarios**:

1. **Given** a first launch with no cached entitlement and a store that reports `premium` as
   owned, **When** the app starts, **Then** it becomes premium without any user action, and the
   indicator shows premium within 5 seconds of the store replying.
2. **Given** a cached premium entitlement and an unreachable store, **When** the app
   cold-starts, **Then** it shows premium from the first frame of the main screen, and the
   premium classifiers can be used.
3. **Given** a first launch with no cache and an unreachable store, **When** the app starts,
   **Then** it shows free and retries the store query (FR-012). When the store becomes
   reachable and reports `premium`, the app becomes premium without any user action.
4. **Given** an owned purchase that the store reports as not yet acknowledged, **When** the app
   restores it, **Then** the app acknowledges it (FR-017).

**Maestro primary scenario**: fake store "owned", fresh install, launch, assert the premium
indicator, open the picker, select Ancestry, assert that Ancestry results appear on the fake
camera face.

---

### User Story 2 - A free user buys premium (Priority: P1)

A free user opens the Premium screen from the status indicator. They see that they are on the
free version, a tongue-in-cheek pitch for the premium classifiers, a note that the classifiers
are for entertainment, and the price in their own currency, as the store reports it. They tap
Purchase, complete the store's payment sheet, and the screen switches to premium with a
celebratory message. The two classifiers unlock straight away.

**Why this priority**: this is the app's only revenue, and it is the primary path through every
other story.

**Independent Test**: fake store with `premium` not owned, a price of "$1.99 (USD)", and a next
purchase outcome of "success". Open the Premium screen, check the free status and the price,
tap Purchase, then check the premium status, the success message, the disabled purchase button,
and that the purchase was acknowledged.

**Acceptance Scenarios**:

1. **Given** a free user and product details from the store, **When** the Premium screen opens,
   **Then** it shows the free status line, the humorous description, the entertainment note,
   the localized product name and description, the store's localized price, an enabled Purchase
   button, a Restore Purchases control and a way back.
2. **Given** the Premium screen with product details, **When** the user taps Purchase and the
   store reports success, **Then**:
   - the purchase is verified (FR-018)
   - the entitlement is recorded on the device
   - the purchase is acknowledged or finished (FR-017)
   - the status line and indicator switch to premium
   - a success message appears on the screen
   - the Purchase button becomes disabled.
3. **Given** a purchase is in progress, **When** the user taps Purchase again, **Then** nothing
   new starts. The button stays disabled until the store answers.
4. **Given** the store can't supply product details (offline or misconfigured), **When** the
   Premium screen opens, **Then** the price shows "Unavailable", Purchase is disabled with a
   short reason, and Restore Purchases is still available.

**Maestro primary scenario**: fake store "not owned, success", tap the status indicator, assert
the free status and the price, tap Purchase, assert the premium status and the success message,
go back, assert the premium indicator.

---

### User Story 3 - Choosing a locked classifier opens the Premium screen (Priority: P2)

A free user sees Ancestry and Character Flaws in the picker, marked as locked. Choosing one
doesn't run it. The Premium screen opens instead, and the classifier they were using stays
selected. If they buy premium from there, they come back to the camera with the classifier they
chose now selected.

**Why this priority**: this is the main way free users discover premium, and it is a native
parity requirement.

**Independent Test**: fake store "not owned, success", fake camera on a face fixture, Age
selected. Choose Character Flaws, confirm the Premium screen opens and that no Character Flaws
result was ever produced. Go back and confirm Age is still selected. Repeat, buy, go back, and
confirm Character Flaws is selected and producing results.

**Acceptance Scenarios**:

1. **Given** a free or pending user, **When** the picker is shown, **Then** Ancestry and
   Character Flaws carry a visible locked marker that screen readers also announce.
2. **Given** a free user on Age, **When** they choose Ancestry, **Then** the Premium screen
   opens, Ancestry is not run, and Age stays selected when they return without buying.
3. **Given** a free user who opened the Premium screen by choosing Ancestry, **When** they buy
   premium and return, **Then** Ancestry is selected and running.
4. **Given** a premium user, **When** the picker is shown, **Then** there are no locked markers,
   and choosing either classifier runs it directly.

**Maestro primary scenario**: fake store "not owned, success", choose Character Flaws, assert
the Premium screen, go back, assert Age is still selected, choose Character Flaws again, tap
Purchase, go back, assert Character Flaws results.

---

### User Story 4 - Purchases that don't succeed are explained clearly (Priority: P2)

When a purchase doesn't complete, the user sees a short, friendly message on the Premium screen
saying what happened and what they can do. The app never shows raw error codes, and never
charges or unlocks by mistake.

The outcomes are:
- canceled by the user
- payment declined
- store or network error
- already owned
- verification failed
- store unavailable

**Why this priority**: these are the paths that create support email and bad reviews when they
are handled badly. Native used English-only toasts that disappear.

**Independent Test**: for each outcome, script the fake store's next purchase result, tap
Purchase, and check the message, the status line and the button state.

**Acceptance Scenarios**:

1. **Given** the user cancels the payment sheet, **When** the store reports canceled, **Then**
   the status stays free, a brief neutral message appears (no error styling), and Purchase is
   enabled again.
2. **Given** the payment is declined, **When** the store reports declined, **Then** the status
   stays free, and a message says the payment didn't go through and suggests checking the
   payment method in the store.
3. **Given** a store or network error, **When** the store reports it, **Then** the status stays
   free, a message says the purchase couldn't be completed and to try again, and Purchase is
   enabled again.
4. **Given** the store says the user already owns `premium`, **When** the user taps Purchase,
   **Then** the app treats it as a restore: it verifies the purchase, becomes premium, and shows
   a message saying they already own premium and it has been restored.
5. **Given** a purchase that fails verification (FR-018), **When** the result arrives,
   **Then** the user is not made premium, the purchase is not acknowledged, and a message says
   the purchase couldn't be verified and to try Restore Purchases or contact support through the
   store.

**Maestro primary scenario**: fake store "not owned, canceled", tap Purchase, assert the
canceled message and the free status. Separate short flows cover declined, error, already owned
and verification failed.

---

### User Story 5 - Pending purchases resolve later (Priority: P2)

Some purchases don't complete straight away:
- Play purchases paid with cash or other delayed payment methods
- iOS Ask to Buy, where a parent must approve a child's request

The app shows the purchase as pending, both on the indicator and on the Premium screen, and
keeps Purchase disabled. When the store later reports the result, the app updates without the
user doing anything: premium if it was approved and paid, back to free if it was declined or
expired. This works whether the result arrives while the app is open or between launches.

**Why this priority**: it is native parity, and Ask to Buy is common on family iPhones.

**Independent Test**: fake store "not owned, pending". Tap Purchase and confirm the pending
state. Trigger the fake store's "pending completes" event and confirm premium with no taps.
Repeat with "pending declined" and confirm the app returns to free with an explanatory message.

**Acceptance Scenarios**:

1. **Given** the store reports a purchase as pending, **When** the result arrives, **Then** the
   indicator and status line show pending, Purchase is disabled, the premium classifiers stay
   locked, and a message explains that the purchase completes once payment or approval is done.
2. **Given** a pending purchase and the app in the foreground, **When** the store reports it
   completed, **Then** the app verifies it, becomes premium and acknowledges it, with no user
   action.
3. **Given** a pending purchase, **When** the app is closed and the purchase completes before
   the next launch, **Then** the next launch shows premium.
4. **Given** a pending purchase, **When** the store reports it declined, canceled or expired,
   **Then** the app returns to free and a message says the pending purchase didn't go through:
   on the Premium screen if it is open, otherwise as the camera screen's brief message.
5. **Given** a pending purchase, **When** the app is restarted with the store unreachable,
   **Then** it still shows pending, not free.

**Maestro primary scenario**: fake store "not owned, pending", tap Purchase, assert the pending
indicator, trigger "pending completes", assert the premium indicator.

---

### User Story 6 - Restore Purchases (Priority: P2)

A user who reinstalled, changed device, or whose status looks wrong taps **Restore Purchases**
on the Premium screen. The app asks the store again and reports one of three results:
- premium was found and restored
- no premium purchase was found for this store account
- the store couldn't be reached

**Why this priority**: the App Store requires a restore control for non-consumables and rejects
apps without one. It is also the self-service fix for "I paid but it says free" on either
platform. Native had none.

**Independent Test**: fake store "owned" with no cached entitlement and with the launch-time
query scripted to fail, so the app starts free. Tap Restore Purchases and confirm premium and the
restored message. Repeat with "not owned" and with "error" and confirm each message.

**Acceptance Scenarios**:

1. **Given** a non-premium user whose store account owns `premium`, **When** they tap Restore
   Purchases, **Then** the app becomes premium and says the purchase was restored.
2. **Given** a store account that doesn't own `premium`, **When** they tap Restore Purchases,
   **Then** the status stays as it was, and a message says no previous purchase was found for
   the account signed in to the store.
3. **Given** the store can't be reached, **When** they tap Restore Purchases, **Then** the
   status stays as it was, and a message says the store couldn't be reached.
4. **Given** a restore is in progress, **When** the user taps Restore Purchases again, **Then**
   no second request starts.

**Maestro primary scenario**: fake store "owned" with a failing launch query, open the Premium
screen, assert free, tap Restore Purchases, assert premium and the restored message.

---

### User Story 7 - Refunds, revocations and Family Sharing (Priority: P3)

If the store refunds or revokes the purchase, the app returns the user to free:
- a Play refund
- an App Store refund
- a Family Sharing member losing access because the organizer stopped sharing or left the family

On iOS, a Family Sharing member gets premium from the organizer's purchase in the same way as
a buyer (see FR-024).

**Why this priority**: it is needed for correctness and store policy, but it is rare.

**Independent Test**: fake store "owned", app premium. Trigger the fake store's "revoked" event
and confirm the app returns to free, the locked markers reappear, and the cache is cleared.
Separately, script "owned via family sharing" and confirm premium.

**Acceptance Scenarios**:

1. **Given** a premium user, **When** the store sends an explicit revocation or refund for
   `premium`, **Then** the app returns to free straight away and updates the cache.
2. **Given** a premium user, **When** a successful store query reports `premium` as not owned
   and there was no explicit revocation, **Then** the app returns to free only after the rule in
   FR-008 is met. A single empty answer or a failed query never downgrades.
3. **Given** a premium user who loses access while using a premium classifier, **When** the
   downgrade happens, **Then** the selection falls back to the default classifier (Age), and the
   user sees a brief message on the camera screen.
4. **Given** an iOS user whose family organizer owns `premium` with Family Sharing on, **When**
   the app queries the store, **Then** the user is premium.

**Maestro primary scenario**: fake store "owned", launch, assert premium, trigger "revoked",
assert the free indicator and the locked marker on Ancestry.

---

### Edge Cases

- **Native upgrade with an unacknowledged purchase**: a native purchase that was never
  acknowledged (for example, the app was killed mid-flow) is acknowledged on first launch of the
  new app, before Play's automatic refund window closes.
- **Acknowledgement fails** (offline): the entitlement is still granted and cached. The
  acknowledgement is retried at every launch and resume until it succeeds.
- **A reinstall or cleared app data**: the cache is lost. The app behaves like a
  first launch and restores from the store automatically.
- **Different store account**: if the device's store account changes to one that doesn't own
  `premium`, the downgrade rule (FR-008) applies. The cache is not a way to keep premium on an
  account that never paid.
- **The store sheet stays open while the app goes to the background**: the result is handled
  when it arrives, including after a resume.
- **Premium screen opened while a query is in flight with no cache**: the status line shows a
  "checking" state, not "free", until the first answer or 10 seconds pass.
- **Verification key missing from a release build**: the release build fails to build. It never
  ships with verification turned off (FR-019).
- **The price string is very long or uses an RTL currency format**: it wraps without truncation.
  Layout follows the RTL rules from 008.
- **A query lists `premium` but it fails verification** (for example, a tampered purchase): it
  never grants premium and is not acknowledged. It counts as "not owned" for the downgrade rule
  (FR-008), so a cached premium survives one such session but not two in a row.
- **Pending on one device, completed on another**: the next query on the first device picks up
  the owned purchase.
- **Purchase interrupted by a crash**: on next launch the store reports the transaction as
  owned, pending or unfinished, and it is handled like any other query result.

## Requirements *(mandatory)*

### Functional Requirements

**Product & scope**

- **FR-001**: The app MUST sell exactly one product: a one-time, non-consumable in-app product
  with the ID `premium` on both Google Play and the App Store.
- **FR-002**: Premium MUST unlock Ancestry and Character Flaws, and nothing else. All other
  classifiers and features MUST work the same for free and premium users.
- **FR-003**: The only network traffic this feature causes MUST be calls to the platform store's
  purchase APIs. There MUST be no app-owned server, receipt-validation service or third-party
  purchase SDK that talks to a non-store backend.

**Entitlement rules (pure core)**

- **FR-004**: The entitlement rules MUST live in the platform-independent core, as a state model
  with Jest unit tests. Its inputs are:
  - the cached entitlement
  - store query results (success with owned / pending / not owned, or failure)
  - purchase results
  - verification results
  - revocation events
  - time

  Its outputs are:
  - the entitlement status: free, pending or premium
  - whether each classifier is unlocked
  - which message, if any, the Premium screen shows
  - whether a purchase must be acknowledged or finished
  - when to query the store next.
- **FR-005**: A classifier MUST be usable only when the core reports it as unlocked. Ancestry
  and Character Flaws are unlocked only in the premium status. Pending does not unlock them.
- **FR-006**: The app MUST store the entitlement status (premium or pending, plus when it was
  last confirmed) on the device, and read it before the main screen's first frame. A cold start
  MUST use the cached status until the store gives an authoritative answer. The cache MUST NOT
  expire on its own: only store answers (FR-008, FR-009) and revocations change it. "Last
  confirmed" is for diagnostics and tests, not for expiry.
- **FR-007**: A failed, timed-out or offline store query MUST NOT change the entitlement status.
- **FR-008**: Without an explicit revocation, premium MUST be removed only after successful store
  queries in **two separate app sessions** in a row both report `premium` as not owned.
  An app session is one process launch (cold start); any number of not-owned answers within one
  launch count once, and an owned answer resets the count. A `premium` purchase that fails
  verification (FR-018) counts as not owned.
  An explicit revocation or refund from the store MUST remove premium immediately.
- **FR-009**: Pending MUST become premium when the store reports the purchase as completed and
  verified. It MUST become free when the store reports it declined, canceled or expired, or when
  a successful query no longer lists it. When pending becomes free, the "didn't go through"
  message is shown once, on the Premium screen if it is open, otherwise on the camera screen in
  the same way as the FR-010 message.
- **FR-010**: When the entitlement is lost while a premium classifier is selected, the selection
  MUST fall back to Age (the default from 003 FR-034), and a brief message MUST say why. The
  fall-back does not overwrite the saved selection (003 FR-039), so a later restore within the same
  launch, or the next launch's restore, brings it back (003 FR-035).

**Store queries & restore**

- **FR-011**: The app MUST query the store for owned purchases:
  - at every launch
  - on every resume to the foreground
  - when the Premium screen opens
  - when the user taps Restore Purchases.

  It MUST also handle purchase updates the store pushes while the app is running.
- **FR-012**: While a purchase is pending, or after a failed query, the app MUST query again
  every 60 seconds while it is in the foreground (native parity), until the state is settled.
- **FR-013**: On the very first launch, an owned `premium` purchase MUST make the user premium
  with no user action (constitution, Release & Migration Constraints).
- **FR-014**: The Premium screen MUST have a Restore Purchases control, visible whenever the
  user isn't premium. It MUST report one of: restored, nothing found for this store account, or
  store unreachable (User Story 6).

**Purchase flow**

- **FR-015**: Tapping Purchase MUST start the store's purchase flow for `premium`. Only one
  purchase or restore request MUST be in progress at a time.
- **FR-016**: Each purchase outcome MUST be shown as an on-screen message on the Premium screen
  that stays until the next action or until the user leaves the screen. Each outcome has its own
  message and resulting status:

  | Outcome | Message | Resulting status |
  |---|---|---|
  | success | celebratory | premium |
  | pending | waiting for payment or approval | pending |
  | canceled | neutral, not an error | unchanged |
  | declined | check the payment method | unchanged |
  | error | try again | unchanged |
  | already owned | restored | premium |
  | verification failed | try Restore, or contact support through the store | unchanged |
  | store unavailable | try later | unchanged |

  Store failures map to outcomes as follows: **store unavailable** when the store says purchases
  can't be made here at all (billing unavailable or not supported, purchases restricted on the
  device, product not sold in this storefront); **declined** only when the store explicitly
  reports that the payment failed; **error** for every other failure (network, service
  disconnected or unavailable, unknown).

  Messages MUST be readable by screen readers and localizable (008), and MUST NOT include raw
  error codes.
- **FR-017**: Every verified purchase of `premium` MUST be acknowledged (Play) or finished
  (App Store), but only after the entitlement has been recorded on the device. Acknowledgements
  that fail MUST be retried at each later launch, resume and query until they succeed.
  Unverified purchases MUST NOT be acknowledged.
- **FR-018**: Every purchase MUST be verified on the device before it grants premium:
  - **iOS**: accept only transactions that the platform's own purchase framework reports as
    cryptographically verified for this app and product. Reject unverified ones.
  - **Android**: check the purchase signature on the device against the app's Play public key,
    and confirm the product ID, the package name and the purchased state.
- **FR-019**: The Play public key MUST be supplied at build time from the environment or the
  build service's secret store, not committed (Principle VI). It is a public key, but this keeps
  native's `local.properties` practice and keeps it out of the secret scanner's way. A release
  build without it MUST fail. Test builds that use the fake store don't need it.

**Status indicator**

- **FR-020**: The main screen MUST show an indicator with three distinct states: free, pending
  and premium. Each state MUST have a distinct icon and an accessible label. Tapping the
  indicator MUST open the Premium screen. Its position on the screen is set by 002.

**Premium screen**

- **FR-021**: The Premium screen MUST show:
  - a status line for free, pending, premium or checking
  - a humorous description of what premium unlocks
  - a one-line note that the classifiers are for entertainment: 003's entertainment line
    (003 FR-029, FR-032), not separate copy
  - the crown art
  - a localized product name and description, from the app's own strings
  - the store's localized price in the format "<price> (<currency>)", or "Unavailable"
  - the Purchase button
  - the Restore Purchases control (FR-014)
  - a way back.
- **FR-022**: The Purchase button MUST be enabled only when the status is free, product details
  are loaded, and no purchase or restore is in progress. When it is disabled, a short visible
  reason MUST say why: already premium, pending, unavailable, or in progress.
- **FR-023**: The copy MUST keep native's tongue-in-cheek tone, for example "elite patron, the
  best of the best of the best! Of the best!". It MUST present Ancestry and Character Flaws as
  entertainment, not as factual analysis of a person (constitution: humorous models). It MUST
  NOT make claims of scientific accuracy that are meant seriously.

**Platform specifics**

- **FR-024**: iOS Family Sharing MUST be **on** for the `premium` product in App Store Connect
  (decided by the maintainer, 2026-11-25; it can't be turned off later). Purchases shared through
  the family MUST entitle the member, and revocations when sharing stops MUST downgrade them
  (User Story 7).
- **FR-025**: iOS Ask to Buy MUST be treated as pending (User Story 5), and its approval or
  decline MUST be handled as the pending result.
- **FR-026**: On Android, Play pending purchases MUST be supported (native parity).

**Locked-classifier gate**

- **FR-027**: While the user isn't premium, the picker MUST mark Ancestry and Character Flaws
  as locked. The mark MUST be visible and announced by screen readers. Choosing one MUST open the
  Premium screen, MUST NOT run that classifier, and MUST keep the current selection.
- **FR-028**: If the user becomes premium during a Premium screen visit that started from a
  locked classifier, the app MUST select that classifier when they return.
- **FR-029**: The Premium screen MUST also be reachable from the Settings entry defined in 007.

**Testability**

- **FR-030**: All store access MUST go through one store interface, with a real implementation
  per platform and a **fake store** implementation.
- **FR-031**: The fake store MUST be configurable at launch by test configuration, and so from
  Maestro. It MUST be able to script:
  - the initial ownership: not owned, owned, owned via family sharing, or pending
  - product details: available with a given price and currency, or unavailable
  - query behaviour: success, failure, or a delay
  - the next purchase outcome: any outcome in FR-016
  - the restore result
  - events to trigger later: pending completes, pending declined, revoked.
- **FR-032**: Release builds MUST NOT be able to turn on the fake store, and this MUST be checked
  automatically (same mechanism as 001 FR-006: the fake store carries its own sentinel string,
  and 001's `release-guard` check is extended to fail if a production bundle contains it). Release
  builds MUST NOT contain any way to
  consume, reset or grant the purchase.
- **FR-033**: Test builds MUST include a "reset to free" action on the fake store. It replaces
  native's debug-only long-press consume. It acts only on the fake store and never calls a real
  store.
- **FR-034**: Every core rule in FR-004 to FR-012 MUST have Jest tests. Each user story's
  primary scenario MUST have a Maestro flow that passes on iOS and Android using the fake store
  and the fake camera.

**Accessibility** (added in cross-spec review)

- **FR-035**: Purchase-outcome messages (FR-016), restore results (FR-014) and the downgrade
  message (FR-010) MUST be announced to screen readers once, politely, when they appear, following
  the app-wide rule in 002 FR-042. A change of the status indicator (FR-020) MUST update its
  accessible label but is not announced separately when a message already says the same thing.

### Intentional differences from the native app

| # | Native | Rewrite | Reason |
|---|---|---|---|
| D1 | Entitlement in memory only. A cold start shows free until Play answers. | Cached on the device (FR-006). Downgrades need an explicit revocation or two sessions of "not owned" (FR-008). | Paying users shouldn't look free offline or at start-up. The two-session rule keeps native's protection against flaky empty answers, while still honouring refunds. |
| D2 | No restore control. | A Restore Purchases control (FR-014). | The App Store requires one for non-consumables. It is also a self-service fix on Android. |
| D3 | Outcomes shown as English-only toasts that disappear, with the order ID on success. | Localized messages that stay on the Premium screen and that screen readers can read (FR-016). No order ID. | Toasts are missed easily, can't be read by screen readers, and are hard to assert in Maestro. The store already emails a receipt with the order ID. |
| D4 | The product title and description come from Play and aren't localized. | The name and description come from the app's own localized strings. Only the price comes from the store (FR-021). | Consistent text on both stores and in all 49 locales. |
| D5 | No entertainment note. The copy claims "astonishingly accurate" analysis. | The copy keeps the joke but frames the classifiers as entertainment (FR-023). | The constitution requires humorous models to be presented as entertainment. It also reduces App Store review risk for an ancestry classifier. |
| D6 | The RSA key comes from `local.properties`, Android only. | iOS uses the platform's built-in verification. Android checks the signature on the device with a key injected at build time. A release build without the key fails (FR-018, FR-019). | There is no backend and no secrets in the repository. See the trade-off below. |
| D7 | A debug long-press consumes the real purchase. | A fake-store "reset to free" in test builds only. Nothing touches a real purchase (FR-033). | Every outcome is scriptable without real billing. Real-store resets go through Play Console refunds and sandbox purchase-history clearing. |
| D8 | Choosing a locked classifier and buying leaves the old classifier selected. | The classifier the user chose is selected after the purchase (FR-028). | It finishes what the user was trying to do. |
| D9 | Premium also removed ads. | Premium unlocks the two classifiers only (FR-002). | Ads are retired by the constitution. |
| D10 | No iOS. | Ask to Buy maps to pending. Family Sharing as decided in FR-024. | New platform. |

**Verification trade-off (D6)**: real security would need a server to validate receipts, and the
constitution rules out any network access beyond the store APIs. On-device verification stops
casual fake purchases but can be bypassed on a rooted or jailbroken device. That is acceptable
for a low-priced, one-time entertainment unlock, and the store-signed data is still the only
thing that grants premium. Relying on the platform framework's verification on iOS avoids
shipping or maintaining any key there.

### Key Entities

- **Product**: `premium`. It has a store-supplied localized price and currency code, and it is
  either available or unavailable.
- **Entitlement**: the status (free, pending or premium), the source (purchase, family sharing
  or restore), when it was last confirmed by the store, the number of sessions in a row that
  reported it as not owned, and whether acknowledgement is still due. Cached on the device.
- **Store transaction**: the product ID, the state (purchased, pending or revoked), whether it
  was verified, and whether it was acknowledged or finished. Only the store holds it, and only
  the store creates it.
- **Purchase outcome**: one of success, pending, canceled, declined, error, already owned,
  verification failed or store unavailable, each with the message to show.
- **Fake store script**: the test-only configuration from FR-031.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In the manual migration check (native 1.54 owner updates to the new build) and in
  the fake-store first-launch flows, **100%** of owners are premium on first launch with zero
  taps. On Play, premium-related "I paid but lost it" reviews and emails during the staged
  rollout stay at or below the native baseline.
- **SC-002**: A cold start with a cached premium entitlement and no network shows premium on the
  first rendered frame in **100%** of runs.
- **SC-003**: Each of the 8 purchase outcomes, plus pending completed, pending declined,
  revocation and restore (found, not found, error), has a passing Jest test and a passing
  Maestro flow on both platforms.
- **SC-004**: A free user can go from the status indicator to a completed fake-store purchase
  in **3 taps or fewer** (indicator, Purchase, store confirmation).
- **SC-005**: **Zero** purchases are automatically refunded by Play for missing acknowledgement
  in the first 30 days after release, as shown in Play Console.
- **SC-006**: The first iOS submission isn't rejected for in-app purchase reasons, such as a
  missing restore control or a broken purchase.
- **SC-007**: The automated check confirms that release builds on both platforms have no way to
  turn on the fake store or reset a purchase.

## Assumptions

- **Price**: the Play price stays as it is. The iOS price is set to the nearest App Store price
  point by the maintainer in App Store Connect. Prices are store configuration, not app code.
- **Store product text** (name and description in the consoles) is set by the maintainer. The
  app doesn't display it (D4).
- **Downgrade rule** (FR-008): "two separate app sessions" is the default. It may be tuned once
  real Play behaviour is seen during the staged rollout.
- **The "checking" state** is shown only on the Premium screen, not on the indicator. The
  indicator has exactly three states, and shows free until an answer arrives when there is no
  cache.
- **Post-downgrade fallback** is Age, the app default (003 FR-034).
- **Manual real-store spot checks** are done before each store release, not in CI:
  - **Play**: with a license tester account, purchase, pending (using the slow test card),
    refund and revoke from Play Console, and confirm the app downgrades.
  - **Play migration**: install native 1.54 from a test track with a license tester who owns
    premium, update to the new build offline and then online, and confirm premium with no
    action.
  - **iOS**: in sandbox or TestFlight, purchase, Ask to Buy (approve and decline), restore on a
    second device, a Family Sharing member (if turned on), and a refund through the sandbox
    tools.
- **Users who stay on native** (old Android versions) keep their in-memory behaviour. Nothing in
  this feature affects them.
- **Native settings** aren't migrated (constitution). Premium is "migrated" by the store, because
  native stored nothing on the device.
- **Dependencies**: the fake camera and the verify gate (001); the picker, the indicator
  position and the default classifier (002); classifier tiers (003); the Settings entry (007);
  string translation and RTL (008).
