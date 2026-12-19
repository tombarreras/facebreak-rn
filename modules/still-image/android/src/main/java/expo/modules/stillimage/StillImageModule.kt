// Still images (004 contracts/still-image-module.md): decode once with EXIF orientation, cap the size,
// composite onto an opaque fill and write a JPEG working copy; keep a working copy decoded and render
// planned viewports of it to RGBA. No business rules (the plan comes from the core). Image bytes are
// never logged, sent or written anywhere but destPath; MediaStore is never touched (FR-021, FR-003).
package expo.modules.stillimage

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.media.ExifInterface
import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class PrepareOptions : Record {
  @Field
  val maxSide: Int = 4096

  @Field
  val fill: String = "#444444"

  @Field
  val quality: Int = 95
}

class ImageDecodeException(message: String?, cause: Throwable? = null) :
  CodedException("ERR_IMAGE_DECODE", message ?: "Could not decode the image", cause)

class ImageWriteException(message: String?, cause: Throwable? = null) :
  CodedException("ERR_IMAGE_WRITE", message ?: "Could not write the working copy", cause)

class ImageHandleException(handle: Int) :
  CodedException("ERR_IMAGE_HANDLE", "Unknown image handle $handle", null)

class ImageRenderException(message: String?, cause: Throwable? = null) :
  CodedException("ERR_IMAGE_RENDER", message ?: "Could not render the viewport", cause)

/**
 * EXIF orientation → (mirror left-right first, then rotate clockwise), the table exported as data
 * from modules/still-image/orientation-table.ts and checked by tests/golden/still-orientation.test.ts.
 */
private fun orientationSteps(orientation: Int): Pair<Boolean, Float> = when (orientation) {
  ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> Pair(true, 0f) // 2
  ExifInterface.ORIENTATION_ROTATE_180 -> Pair(false, 180f) // 3
  ExifInterface.ORIENTATION_FLIP_VERTICAL -> Pair(true, 180f) // 4
  ExifInterface.ORIENTATION_TRANSPOSE -> Pair(true, 270f) // 5
  ExifInterface.ORIENTATION_ROTATE_90 -> Pair(false, 90f) // 6
  ExifInterface.ORIENTATION_TRANSVERSE -> Pair(true, 90f) // 7
  ExifInterface.ORIENTATION_ROTATE_270 -> Pair(false, 270f) // 8
  else -> Pair(false, 0f) // 1 and unknown
}

class StillImageModule : Module() {
  private val images = mutableMapOf<Int, Bitmap>()
  private var nextHandle = 1

  private fun open(uri: String): InputStream {
    val parsed = Uri.parse(uri)
    return when (parsed.scheme) {
      null, "file" -> FileInputStream(File(parsed.path ?: uri))
      else -> appContext.reactContext?.contentResolver?.openInputStream(parsed)
        ?: throw ImageDecodeException("Cannot open the image")
    }
  }

  private fun filePath(pathOrUri: String): File {
    val parsed = Uri.parse(pathOrUri)
    return File(if (parsed.scheme == "file") parsed.path ?: pathOrUri else pathOrUri)
  }

  private fun parseFill(fill: String): Int =
    try {
      Color.parseColor(fill)
    } catch (e: IllegalArgumentException) {
      Color.rgb(0x44, 0x44, 0x44)
    }

  override fun definition() = ModuleDefinition {
    Name("StillImage")

    AsyncFunction("prepareImage") { sourceUri: String, destPath: String, options: PrepareOptions ->
      val maxSide = max(1, options.maxSide)
      // Bounds first, so a 50 MP photo is decoded with a power-of-two sample size (research §2).
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      try {
        open(sourceUri).use { BitmapFactory.decodeStream(it, null, bounds) }
      } catch (e: CodedException) {
        throw e
      } catch (e: Throwable) {
        throw ImageDecodeException(e.message, e)
      }
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw ImageDecodeException("Not an image the system can decode")
      val orientation = try {
        open(sourceUri).use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
      } catch (e: Throwable) {
        ExifInterface.ORIENTATION_NORMAL
      }
      var sample = 1
      while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
      val decodeOptions = BitmapFactory.Options().apply {
        inSampleSize = sample
        inPreferredConfig = Bitmap.Config.ARGB_8888
      }
      val decoded = try {
        open(sourceUri).use { BitmapFactory.decodeStream(it, null, decodeOptions) }
      } catch (e: Throwable) {
        throw ImageDecodeException(e.message, e)
      } ?: throw ImageDecodeException("Not an image the system can decode")

      val (flipX, rotate) = orientationSteps(orientation)
      val turned = rotate == 90f || rotate == 270f
      val uprightW = if (turned) decoded.height else decoded.width
      val uprightH = if (turned) decoded.width else decoded.height
      val scale = min(1f, maxSide.toFloat() / max(uprightW, uprightH).toFloat())
      val outW = max(1, (uprightW * scale).roundToInt())
      val outH = max(1, (uprightH * scale).roundToInt())
      val working: Bitmap
      try {
        val matrix = Matrix()
        if (flipX) matrix.postScale(-1f, 1f)
        matrix.postRotate(rotate)
        // Move the transformed image back to the origin, then scale it to the output size.
        val mapped = RectF(0f, 0f, decoded.width.toFloat(), decoded.height.toFloat())
        matrix.mapRect(mapped)
        matrix.postTranslate(-mapped.left, -mapped.top)
        matrix.postScale(outW.toFloat() / uprightW.toFloat(), outH.toFloat() / uprightH.toFloat())
        working = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(working)
        // Transparent pixels become the fill (spec Edge Cases, A-24).
        canvas.drawColor(parseFill(options.fill))
        canvas.drawBitmap(decoded, matrix, Paint(Paint.FILTER_BITMAP_FLAG))
      } catch (e: Throwable) {
        throw ImageDecodeException(e.message, e)
      } finally {
        decoded.recycle()
      }
      try {
        // Written to a temporary name and renamed: nothing is partially written.
        val dest = filePath(destPath)
        dest.parentFile?.mkdirs()
        val temp = File(dest.parentFile, "${dest.name}.tmp")
        FileOutputStream(temp).use { out ->
          if (!working.compress(Bitmap.CompressFormat.JPEG, options.quality.coerceIn(0, 100), out)) throw ImageWriteException("JPEG encoding failed")
        }
        if (dest.exists()) dest.delete()
        if (!temp.renameTo(dest)) {
          temp.delete()
          throw ImageWriteException("Could not rename the working copy")
        }
      } catch (e: CodedException) {
        throw e
      } catch (e: Throwable) {
        throw ImageWriteException(e.message, e)
      } finally {
        working.recycle()
      }
      mapOf("width" to outW, "height" to outH)
    }

    AsyncFunction("openImage") { path: String ->
      val bitmap = try {
        BitmapFactory.decodeFile(filePath(path).path, BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 })
      } catch (e: Throwable) {
        throw ImageDecodeException(e.message, e)
      } ?: throw ImageDecodeException("Could not open the working copy")
      synchronized(images) {
        val handle = nextHandle++
        images[handle] = bitmap
        handle
      }
    }

    // Returned as a ByteArray (copied to a JS Uint8Array on the JS thread), never read from the JS heap
    // on the module queue (002 research A-43).
    AsyncFunction("renderViewport") { handle: Int, frameWidth: Int, frameHeight: Int, rects: List<Double>, fill: String ->
      val image = synchronized(images) { images[handle] } ?: throw ImageHandleException(handle)
      if (frameWidth < 1 || frameHeight < 1 || frameWidth > 2048 || frameHeight > 2048) throw ImageRenderException("Frame ${frameWidth}x$frameHeight is outside 1..2048")
      try {
        val frame = Bitmap.createBitmap(frameWidth, frameHeight, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(frame)
        canvas.drawColor(parseFill(fill))
        if (rects.size == 8) {
          val src = Rect(rects[0].toInt(), rects[1].toInt(), rects[2].toInt(), rects[3].toInt())
          val dst = RectF(rects[4].toFloat(), rects[5].toFloat(), rects[6].toFloat(), rects[7].toFloat())
          canvas.drawBitmap(image, src, dst, Paint(Paint.FILTER_BITMAP_FLAG))
        }
        // ARGB_8888 stores its pixels as R, G, B, A bytes in memory: the frame copies out as RGBA.
        val buffer = ByteBuffer.allocate(frameWidth * frameHeight * 4)
        frame.copyPixelsToBuffer(buffer)
        frame.recycle()
        buffer.array()
      } catch (e: OutOfMemoryError) {
        throw ImageRenderException(e.message, e)
      } catch (e: CodedException) {
        throw e
      } catch (e: Throwable) {
        throw ImageRenderException(e.message, e)
      }
    }

    AsyncFunction("closeImage") { handle: Int ->
      synchronized(images) { images.remove(handle) }?.recycle()
      Unit
    }

    OnDestroy {
      synchronized(images) {
        images.values.forEach { it.recycle() }
        images.clear()
      }
    }
  }
}
