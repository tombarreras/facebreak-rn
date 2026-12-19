// Google Play Billing for FaceBreak Premium (006 contracts/store-billing-module.md § Android behaviour;
// research §2, §5, A-7, A-12, A-13). Reports facts only: the purchases Play lists, the RSA signature
// result, and grouped failure codes. Every entitlement decision is made in the core. There is no
// consume, refund, reset or grant call (FR-032), and no purchase data is logged.
package expo.modules.storebilling

import android.content.Context
import android.content.pm.PackageManager
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.PublicKey

/** The manifest meta-data written at prebuild from FACEBREAK_PLAY_PUBLIC_KEY (app.config.ts). */
private const val PLAY_KEY_META_DATA = "com.thomasjbarrerasconsulting.faces.PLAY_PUBLIC_KEY"

class StoreBillingModule : Module() {
  private val lock = Any()
  private var client: BillingClient? = null
  private var connecting = false
  private val waiters = mutableListOf<(BillingResult?) -> Unit>()
  private var pendingPurchase: Promise? = null
  private var suppressNextFailure = false
  private var keyLoaded = false
  private var key: PublicKey? = null

  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw IllegalStateException("No React context")

  override fun definition() = ModuleDefinition {
    Name("StoreBilling")

    Events("onTransaction", "onPurchaseFailed")

    Constant("packageName") { appContext.reactContext?.packageName ?: "" }

    // Play lists pending purchases (research A-9).
    Constant("listsPending") { true }

    AsyncFunction("queryOwned") { promise: Promise -> queryOwned(promise) }

    AsyncFunction("restore") { promise: Promise -> queryOwned(promise) }

    AsyncFunction("loadProduct") { productId: String, promise: Promise ->
      withClient(onError = { promise.resolve(null) }) { billing ->
        billing.queryProductDetailsAsync(productParams(productId)) { result, details ->
          val offer = details.productDetailsList.firstOrNull { it.productId == productId }?.oneTimePurchaseOfferDetails
          if (result.responseCode == BillingResponseCode.OK && offer != null) {
            promise.resolve(mapOf("price" to offer.formattedPrice, "currency" to offer.priceCurrencyCode))
          } else {
            promise.resolve(null)
          }
        }
      }
    }

    AsyncFunction("purchase") { productId: String, promise: Promise -> purchase(productId, promise) }

    AsyncFunction("finish") { token: String, promise: Promise ->
      withClient(onError = { promise.resolve(false) }) { billing ->
        val params = AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build()
        billing.acknowledgePurchase(params) { result -> promise.resolve(result.responseCode == BillingResponseCode.OK) }
      }
    }

    OnDestroy {
      synchronized(lock) {
        client?.endConnection()
        client = null
        connecting = false
      }
    }
  }

  private val purchasesUpdated = PurchasesUpdatedListener { result, purchases ->
    val waiting: Promise?
    val suppress: Boolean
    synchronized(lock) {
      waiting = pendingPurchase
      pendingPurchase = null
      suppress = suppressNextFailure
      suppressNextFailure = false
    }
    if (result.responseCode == BillingResponseCode.OK && purchases != null) {
      val transactions = purchases.flatMap { transactions(it) }
      val first = transactions.firstOrNull()
      if (waiting != null) {
        when {
          first == null -> waiting.resolve(mapOf("kind" to "failed", "failure" to "unknown"))
          first["state"] == "pending" -> waiting.resolve(mapOf("kind" to "pending", "transaction" to first))
          else -> waiting.resolve(mapOf("kind" to "purchased", "transaction" to first))
        }
        transactions.drop(1).forEach { sendEvent("onTransaction", it) }
      } else {
        // A pending purchase that completed later, or a purchase made outside the app (FR-011).
        transactions.forEach { sendEvent("onTransaction", it) }
      }
    } else {
      val failure = failureFor(result)
      if (waiting != null) {
        waiting.resolve(mapOf("kind" to "failed", "failure" to failure))
      } else if (!suppress) {
        sendEvent("onPurchaseFailed", mapOf("failure" to failure))
      }
    }
  }

  private fun queryOwned(promise: Promise) {
    withClient(onError = { promise.resolve(mapOf("ok" to false, "failure" to failureFor(it))) }) { billing ->
      val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build()
      billing.queryPurchasesAsync(params) { result, purchases ->
        if (result.responseCode == BillingResponseCode.OK) {
          promise.resolve(mapOf("ok" to true, "transactions" to purchases.flatMap { transactions(it) }))
        } else {
          promise.resolve(mapOf("ok" to false, "failure" to failureFor(result)))
        }
      }
    }
  }

  private fun purchase(productId: String, promise: Promise) {
    synchronized(lock) {
      if (pendingPurchase != null) {
        promise.resolve(mapOf("kind" to "failed", "failure" to "unknown"))
        return
      }
    }
    withClient(onError = { promise.resolve(mapOf("kind" to "failed", "failure" to failureFor(it))) }) { billing ->
      billing.queryProductDetailsAsync(productParams(productId)) { detailsResult, details ->
        val product = details.productDetailsList.firstOrNull { it.productId == productId }
        val activity = appContext.currentActivity
        if (detailsResult.responseCode != BillingResponseCode.OK || product == null) {
          promise.resolve(mapOf("kind" to "failed", "failure" to if (detailsResult.responseCode == BillingResponseCode.OK) "unavailable" else failureFor(detailsResult)))
          return@queryProductDetailsAsync
        }
        if (activity == null) {
          promise.resolve(mapOf("kind" to "failed", "failure" to "unknown"))
          return@queryProductDetailsAsync
        }
        val flow = BillingFlowParams.newBuilder()
          .setProductDetailsParamsList(listOf(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(product).build()))
          .build()
        synchronized(lock) { pendingPurchase = promise }
        activity.runOnUiThread {
          val launched = billing.launchBillingFlow(activity, flow)
          if (launched.responseCode != BillingResponseCode.OK) {
            val waiting = synchronized(lock) {
              val current = pendingPurchase
              if (current === promise) {
                pendingPurchase = null
                suppressNextFailure = true
              }
              current
            }
            if (waiting === promise) promise.resolve(mapOf("kind" to "failed", "failure" to failureFor(launched)))
          }
        }
      }
    }
  }

  private fun productParams(productId: String): QueryProductDetailsParams {
    val product = QueryProductDetailsParams.Product.newBuilder()
      .setProductId(productId)
      .setProductType(BillingClient.ProductType.INAPP)
      .build()
    return QueryProductDetailsParams.newBuilder().setProductList(listOf(product)).build()
  }

  /** One transaction per product of a Play purchase; unspecified states are skipped. */
  private fun transactions(purchase: Purchase): List<Map<String, Any?>> {
    val state = when (purchase.purchaseState) {
      Purchase.PurchaseState.PURCHASED -> "purchased"
      Purchase.PurchaseState.PENDING -> "pending"
      else -> return emptyList()
    }
    val signatureValid = PurchaseSignature.isValid(publicKey(), purchase.originalJson, purchase.signature)
    return purchase.products.map { productId ->
      mapOf(
        "productId" to productId,
        "state" to state,
        "token" to purchase.purchaseToken,
        "acknowledged" to purchase.isAcknowledged,
        "ownership" to "purchased",
        "originalJson" to purchase.originalJson,
        "signatureValid" to signatureValid,
      )
    }
  }

  private fun publicKey(): PublicKey? {
    synchronized(lock) {
      if (!keyLoaded) {
        keyLoaded = true
        key = try {
          val info = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
          PurchaseSignature.publicKey(info.metaData?.getString(PLAY_KEY_META_DATA))
        } catch (_: Exception) {
          null
        }
      }
      return key
    }
  }

  /** research §2 and A5: the module reports a failure code; the core groups it into an outcome. */
  private fun failureFor(result: BillingResult?): String {
    if (result == null) return "service"
    if (result.onPurchasesUpdatedSubResponseCode == BillingClient.OnPurchasesUpdatedSubResponseCode.PAYMENT_DECLINED_DUE_TO_INSUFFICIENT_FUNDS) return "declined"
    return when (result.responseCode) {
      BillingResponseCode.USER_CANCELED -> "canceled"
      BillingResponseCode.ITEM_ALREADY_OWNED -> "already-owned"
      BillingResponseCode.BILLING_UNAVAILABLE, BillingResponseCode.FEATURE_NOT_SUPPORTED, BillingResponseCode.ITEM_UNAVAILABLE -> "unavailable"
      BillingResponseCode.NETWORK_ERROR, BillingResponseCode.SERVICE_TIMEOUT -> "network"
      BillingResponseCode.SERVICE_DISCONNECTED, BillingResponseCode.SERVICE_UNAVAILABLE -> "service"
      else -> "unknown"
    }
  }

  /** Runs `ready` with a connected client; a connection failure calls `onError` instead. Never throws. */
  private fun withClient(onError: (BillingResult?) -> Unit, ready: (BillingClient) -> Unit) {
    val billing: BillingClient
    // The ready/connect decision is taken once, inside the lock. Re-reading isReady outside the
    // lock could run `ready` directly after a waiter was queued (the client can reconnect by
    // itself via enableAutoServiceReconnection), leaving `connecting` stuck at true and the
    // queued waiter to call `ready` a second time.
    val readyNow: Boolean
    synchronized(lock) {
      val existing = client ?: try {
        BillingClient.newBuilder(context)
          .setListener(purchasesUpdated)
          .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
          .enableAutoServiceReconnection()
          .build()
          .also { client = it }
      } catch (_: Exception) {
        null
      }
      if (existing == null) {
        onError(null)
        return
      }
      billing = existing
      readyNow = billing.isReady
      if (!readyNow) {
        waiters.add { result -> if (result != null && result.responseCode == BillingResponseCode.OK) runSafely(onError) { ready(billing) } else onError(result) }
        if (connecting) return
        connecting = true
      }
    }
    if (readyNow) {
      runSafely(onError) { ready(billing) }
      return
    }
    try {
      billing.startConnection(object : BillingClientStateListener {
        override fun onBillingSetupFinished(result: BillingResult) = settleConnection(result)
        override fun onBillingServiceDisconnected() = settleConnection(null)
      })
    } catch (_: Exception) {
      settleConnection(null)
    }
  }

  private fun settleConnection(result: BillingResult?) {
    val ready: List<(BillingResult?) -> Unit>
    synchronized(lock) {
      connecting = false
      ready = waiters.toList()
      waiters.clear()
    }
    ready.forEach { it(result) }
  }

  private fun runSafely(onError: (BillingResult?) -> Unit, body: () -> Unit) {
    try {
      body()
    } catch (_: Exception) {
      onError(null)
    }
  }
}
