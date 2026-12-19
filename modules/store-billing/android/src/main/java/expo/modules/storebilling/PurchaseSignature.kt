// Play purchase signature check (006 research §5, A-13; native Security.java): SHA1withRSA over the
// signed purchase JSON with the app's Play public key. Only the signature is checked here; the core
// checks the package, product and state in the signed JSON (verifyPurchase). Nothing is logged.
package expo.modules.storebilling

import android.util.Base64
import java.security.KeyFactory
import java.security.PublicKey
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

internal object PurchaseSignature {
  private const val KEY_FACTORY_ALGORITHM = "RSA"
  private const val SIGNATURE_ALGORITHM = "SHA1withRSA"

  /** The decoded key, or null when it is missing or invalid (every purchase is then unverified, A-12). */
  fun publicKey(base64Key: String?): PublicKey? {
    if (base64Key.isNullOrBlank()) return null
    return try {
      val decoded = Base64.decode(base64Key, Base64.DEFAULT)
      KeyFactory.getInstance(KEY_FACTORY_ALGORITHM).generatePublic(X509EncodedKeySpec(decoded))
    } catch (_: Exception) {
      null
    }
  }

  /** True when `signature` (base64) is a valid signature of `signedData` with `key`. */
  fun isValid(key: PublicKey?, signedData: String?, signature: String?): Boolean {
    if (key == null || signedData.isNullOrEmpty() || signature.isNullOrEmpty()) return false
    return try {
      val signatureBytes = Base64.decode(signature, Base64.DEFAULT)
      val verifier = Signature.getInstance(SIGNATURE_ALGORITHM)
      verifier.initVerify(key)
      verifier.update(signedData.toByteArray(Charsets.UTF_8))
      verifier.verify(signatureBytes)
    } catch (_: Exception) {
      false
    }
  }
}
