// App Store purchases for FaceBreak Premium with StoreKit 2 (006 contracts/store-billing-module.md
// § iOS behaviour; research §4, A-9, A-24; FR-018, FR-024, FR-025). Reports facts only: the
// transactions StoreKit lists, whether StoreKit verified them, Family Sharing, revocations and
// grouped failure codes. Every entitlement decision is made in the core. There is no consume, refund,
// reset or grant call (FR-032), and no purchase data is logged.
import ExpoModulesCore
import Foundation
import StoreKit

public final class StoreBillingModule: Module {
  private let lock = NSLock()
  /// Verified transactions reported to JS, by token, so finish(token) can finish them (FR-017).
  private var held: [String: StoreKit.Transaction] = [:]
  private var updates: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("StoreBilling")

    Events("onTransaction", "onPurchaseFailed")

    Constant("packageName") { Bundle.main.bundleIdentifier ?? "" }

    // StoreKit never lists a pending (Ask to Buy) purchase (research A-9).
    Constant("listsPending") { false }

    OnCreate {
      self.listenForUpdates()
    }

    OnDestroy {
      self.updates?.cancel()
      self.updates = nil
    }

    AsyncFunction("queryOwned") { (promise: Promise) in
      Task {
        promise.resolve(await self.queryOwned())
      }
    }

    AsyncFunction("restore") { (promise: Promise) in
      Task {
        do {
          // A-24: Apple's restore control syncs with the App Store (it may ask the user to sign in).
          try await AppStore.sync()
        } catch {
          promise.resolve(["ok": false, "failure": self.failure(error)] as [String: Any])
          return
        }
        promise.resolve(await self.queryOwned())
      }
    }

    AsyncFunction("loadProduct") { (productId: String, promise: Promise) in
      Task {
        do {
          guard let product = try await StoreKit.Product.products(for: [productId]).first else {
            promise.resolve(nil)
            return
          }
          promise.resolve(["price": product.displayPrice, "currency": product.priceFormatStyle.currencyCode] as [String: Any])
        } catch {
          promise.resolve(nil)
        }
      }
    }

    AsyncFunction("purchase") { (productId: String, promise: Promise) in
      Task {
        promise.resolve(await self.purchase(productId))
      }
    }

    AsyncFunction("finish") { (token: String, promise: Promise) in
      Task {
        promise.resolve(await self.finish(token))
      }
    }
  }

  private func listenForUpdates() {
    updates?.cancel()
    updates = Task.detached { [weak self] in
      // Pending purchases completing, Ask to Buy approvals, refunds, revocations and Family Sharing
      // changes, including those that happened while the app was closed (FR-011).
      for await result in StoreKit.Transaction.updates {
        guard let self else { return }
        self.sendEvent("onTransaction", self.transaction(result, acknowledged: false))
      }
    }
  }

  private func queryOwned() async -> [String: Any] {
    var unfinished = Set<UInt64>()
    for await result in StoreKit.Transaction.unfinished {
      unfinished.insert(result.unsafePayloadValue.id)
    }
    var transactions: [[String: Any]] = []
    var entitled = Set<String>()
    for await result in StoreKit.Transaction.currentEntitlements {
      let payload = result.unsafePayloadValue
      entitled.insert(payload.productID)
      transactions.append(transaction(result, acknowledged: !unfinished.contains(payload.id)))
    }
    // A revocation that happened while the app was closed is reported as an explicit revocation.
    var latest: [String: VerificationResult<StoreKit.Transaction>] = [:]
    for await result in StoreKit.Transaction.all {
      let payload = result.unsafePayloadValue
      if entitled.contains(payload.productID) { continue }
      if let previous = latest[payload.productID], previous.unsafePayloadValue.purchaseDate >= payload.purchaseDate { continue }
      latest[payload.productID] = result
    }
    for result in latest.values where result.unsafePayloadValue.revocationDate != nil {
      transactions.append(transaction(result, acknowledged: !unfinished.contains(result.unsafePayloadValue.id)))
    }
    return ["ok": true, "transactions": transactions]
  }

  private func purchase(_ productId: String) async -> [String: Any] {
    do {
      guard let product = try await StoreKit.Product.products(for: [productId]).first else {
        return ["kind": "failed", "failure": "unavailable"]
      }
      let result = try await product.purchase()
      switch result {
      case .success(let verification):
        return ["kind": "purchased", "transaction": transaction(verification, acknowledged: false)]
      case .pending:
        // Ask to Buy or a deferred payment (FR-025); the outcome arrives through StoreKit.Transaction.updates.
        return ["kind": "pending"]
      case .userCancelled:
        return ["kind": "failed", "failure": "canceled"]
      @unknown default:
        return ["kind": "failed", "failure": "unknown"]
      }
    } catch {
      return ["kind": "failed", "failure": failure(error)]
    }
  }

  private func finish(_ token: String) async -> Bool {
    if let held = take(token) {
      await held.finish()
      return true
    }
    for await result in StoreKit.Transaction.unfinished {
      if case .verified(let transaction) = result, String(transaction.id) == token {
        await transaction.finish()
        return true
      }
    }
    // Not unfinished any more: nothing is left to do.
    return true
  }

  private func hold(_ transaction: StoreKit.Transaction) {
    lock.lock()
    held[String(transaction.id)] = transaction
    lock.unlock()
  }

  private func take(_ token: String) -> StoreKit.Transaction? {
    lock.lock()
    defer { lock.unlock() }
    return held.removeValue(forKey: token)
  }

  private func transaction(_ result: VerificationResult<StoreKit.Transaction>, acknowledged: Bool) -> [String: Any] {
    let payload: StoreKit.Transaction
    let verified: Bool
    switch result {
    case .verified(let transaction):
      payload = transaction
      verified = true
      hold(transaction)
    case .unverified(let transaction, _):
      payload = transaction
      verified = false
    }
    return [
      "productId": payload.productID,
      "state": payload.revocationDate != nil ? "revoked" : "purchased",
      "token": String(payload.id),
      "acknowledged": acknowledged,
      "ownership": payload.ownershipType == .familyShared ? "family" : "purchased",
      "platformVerified": verified,
    ]
  }

  /// research §4 and A5: the module reports a failure code; the core groups it into an outcome.
  private func failure(_ error: Error) -> String {
    if let purchaseError = error as? StoreKit.Product.PurchaseError {
      switch purchaseError {
      case .purchaseNotAllowed, .productUnavailable:
        return "unavailable"
      default:
        return "unknown"
      }
    }
    if let storeError = error as? StoreKitError {
      switch storeError {
      case .notAvailableInStorefront:
        return "unavailable"
      case .networkError:
        return "network"
      case .userCancelled:
        return "canceled"
      case .systemError:
        return "service"
      default:
        return "unknown"
      }
    }
    return "unknown"
  }
}
