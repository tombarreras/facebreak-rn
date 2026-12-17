// ML Kit face detection on an RGBA frame (contracts/face-detector-module.md). The frame bytes are
// copied into a Bitmap, handed to ML Kit and released when detection completes; nothing is kept,
// written or logged (FR-021).
package expo.modules.facedetector

import android.graphics.Bitmap
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetector
import com.google.mlkit.vision.face.FaceDetectorOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.typedarray.Uint8Array

class DetectOptions : Record {
  @Field
  val performanceMode: String = "fast"

  @Field
  val minFaceSize: Double = 0.1
}

class FaceDetectionException(message: String?, cause: Throwable? = null) :
  CodedException("ERR_FACE_DETECTION", message ?: "Face detection failed", cause)

class FaceDetectorModule : Module() {
  // One detector per performance mode and minimum size, created lazily, closed in OnDestroy.
  private val detectors = mutableMapOf<String, FaceDetector>()

  private fun detectorFor(options: DetectOptions): FaceDetector {
    val accurate = options.performanceMode == "accurate"
    val key = "${if (accurate) "accurate" else "fast"}:${options.minFaceSize}"
    return synchronized(detectors) {
      detectors.getOrPut(key) {
        val builder = FaceDetectorOptions.Builder()
          .setPerformanceMode(if (accurate) FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE else FaceDetectorOptions.PERFORMANCE_MODE_FAST)
          .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_NONE)
          .setContourMode(FaceDetectorOptions.CONTOUR_MODE_NONE)
          .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_NONE)
          .setMinFaceSize(options.minFaceSize.toFloat())
        FaceDetection.getClient(builder.build())
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("FaceDetector")

    AsyncFunction("detectFaces") { rgba: Uint8Array, width: Int, height: Int, options: DetectOptions, promise: Promise ->
      if (width <= 0 || height <= 0 || rgba.byteLength != width * height * 4) {
        promise.reject(FaceDetectionException("Expected ${width * height * 4} RGBA bytes for ${width}x$height, got ${rgba.byteLength}"))
        return@AsyncFunction
      }
      val bitmap: Bitmap
      try {
        bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        // ARGB_8888 stores its pixels as R, G, B, A bytes in memory: the RGBA frame copies as is.
        bitmap.copyPixelsFromBuffer(rgba.toDirectBuffer())
      } catch (e: Throwable) {
        promise.reject(FaceDetectionException(e.message, e))
        return@AsyncFunction
      }
      detectorFor(options).process(InputImage.fromBitmap(bitmap, 0))
        .addOnSuccessListener { faces ->
          promise.resolve(
            faces.map { face ->
              val box = face.boundingBox
              mapOf("left" to box.left, "top" to box.top, "right" to box.right, "bottom" to box.bottom)
            },
          )
        }
        .addOnFailureListener { e -> promise.reject(FaceDetectionException(e.message, e)) }
        .addOnCompleteListener { bitmap.recycle() }
    }

    OnDestroy {
      synchronized(detectors) {
        detectors.values.forEach { it.close() }
        detectors.clear()
      }
    }
  }
}
