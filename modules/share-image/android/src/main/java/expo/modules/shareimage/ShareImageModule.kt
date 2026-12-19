// Share images (005 contracts/share-image-module.md): measure text with the platform fonts and draw a
// ShareComposition from the core, in order, to a JPEG (quality 100, no metadata). No business rules:
// every position, size and colour comes from the composition. Image bytes are never logged, sent or
// written anywhere but destPath (via <destPath>.part and a rename); the shared photo library is never touched
// (FR-017, FR-025, FR-027). Framework APIs only: no third-party dependency and no native library.
package expo.modules.shareimage

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import kotlin.math.max
import kotlin.math.roundToInt

class ShareInputException(message: String?, cause: Throwable? = null) :
  CodedException("ERR_SHARE_INPUT", message ?: "Invalid share composition", cause)

class ShareDecodeException(message: String?, cause: Throwable? = null) :
  CodedException("ERR_SHARE_DECODE", message ?: "Could not decode the working copy", cause)

class ShareRenderException(message: String?, cause: Throwable? = null) :
  CodedException("ERR_SHARE_RENDER", message ?: "Could not draw the share image", cause)

class ShareWriteException(message: String?, cause: Throwable? = null) :
  CodedException("ERR_SHARE_WRITE", message ?: "Could not write the share image", cause)

private const val MAX_SIDE = 4096

/** CSS colours as the core writes them: #RRGGBB, #RRGGBBAA (CSS order) and rgba(r,g,b,a). */
internal fun parseCssColor(value: String): Int {
  val v = value.trim()
  if (v.startsWith("#")) {
    val hex = v.substring(1)
    val n = hex.toLongOrNull(16) ?: throw ShareInputException("Invalid colour")
    return when (hex.length) {
      6 -> Color.rgb(((n shr 16) and 0xFF).toInt(), ((n shr 8) and 0xFF).toInt(), (n and 0xFF).toInt())
      8 -> Color.argb((n and 0xFF).toInt(), ((n shr 24) and 0xFF).toInt(), ((n shr 16) and 0xFF).toInt(), ((n shr 8) and 0xFF).toInt())
      else -> throw ShareInputException("Invalid colour")
    }
  }
  val match = Regex("""^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$""").find(v)
    ?: throw ShareInputException("Invalid colour")
  val (r, g, b) = match.destructured
  val a = match.groupValues[4].ifEmpty { "1" }.toDouble()
  return Color.argb((a.coerceIn(0.0, 1.0) * 255).roundToInt(), r.toDouble().roundToInt(), g.toDouble().roundToInt(), b.toDouble().roundToInt())
}

/** The system font: regular or semibold (600 on API 28+, bold below), optionally italic. */
internal fun typeface(weight: String, italic: Boolean): Typeface {
  val semibold = weight == "semibold"
  return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
    Typeface.create(Typeface.DEFAULT, if (semibold) 600 else 400, italic)
  } else {
    val style = when {
      semibold && italic -> Typeface.BOLD_ITALIC
      semibold -> Typeface.BOLD
      italic -> Typeface.ITALIC
      else -> Typeface.NORMAL
    }
    Typeface.create(Typeface.DEFAULT, style)
  }
}

private fun textPaint(weight: String, italic: Boolean, size: Float): Paint =
  Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
    typeface = typeface(weight, italic)
    textSize = size
  }

private fun rectOf(json: JSONObject): RectF =
  RectF(json.getDouble("left").toFloat(), json.getDouble("top").toFloat(), json.getDouble("right").toFloat(), json.getDouble("bottom").toFloat())

class ShareImageModule : Module() {
  private fun filePath(pathOrUri: String): File {
    val parsed = Uri.parse(pathOrUri)
    return File(if (parsed.scheme == "file") parsed.path ?: pathOrUri else pathOrUri)
  }

  private fun drawPhoto(canvas: Canvas, photo: JSONObject, frameRgba: ByteArray, width: Int, height: Int) {
    val filter = Paint(Paint.FILTER_BITMAP_FLAG)
    when (photo.getString("kind")) {
      "frame" -> {
        val fw = photo.getInt("width")
        val fh = photo.getInt("height")
        if (fw < 1 || fh < 1 || frameRgba.size != fw * fh * 4) throw ShareInputException("Frame bytes do not match ${fw}x$fh")
        // ARGB_8888 stores its pixels as R, G, B, A bytes in memory: the RGBA frame copies in as is.
        val bitmap = Bitmap.createBitmap(fw, fh, Bitmap.Config.ARGB_8888)
        try {
          bitmap.copyPixelsFromBuffer(ByteBuffer.wrap(frameRgba))
          canvas.save()
          // The front lens shows a mirror image: the photo is flipped about the output centre (FR-008).
          if (photo.getBoolean("mirrored")) canvas.scale(-1f, 1f, width / 2f, height / 2f)
          canvas.drawBitmap(bitmap, null, rectOf(photo.getJSONObject("dest")), filter)
          canvas.restore()
        } finally {
          bitmap.recycle()
        }
      }
      "working-copy" -> {
        if (photo.isNull("source") || photo.isNull("dest")) return
        val source = photo.getJSONObject("source")
        val src = Rect(source.getInt("left"), source.getInt("top"), source.getInt("right"), source.getInt("bottom"))
        val dest = rectOf(photo.getJSONObject("dest"))
        val path = filePath(photo.getString("path")).path
        // Only the visible rectangle is decoded, sampled so it is still at least the drawn size (§3).
        var sample = 1
        while (src.width() / (sample * 2) >= dest.width() && src.height() / (sample * 2) >= dest.height()) sample *= 2
        val region = try {
          @Suppress("DEPRECATION")
          val decoder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) BitmapRegionDecoder.newInstance(path) else BitmapRegionDecoder.newInstance(path, false)
          try {
            decoder?.decodeRegion(src, BitmapFactory.Options().apply {
              inSampleSize = sample
              inPreferredConfig = Bitmap.Config.ARGB_8888
            })
          } finally {
            decoder?.recycle()
          }
        } catch (e: OutOfMemoryError) {
          throw ShareRenderException(e.message, e)
        } catch (e: Throwable) {
          throw ShareDecodeException(e.message, e)
        } ?: throw ShareDecodeException("Could not decode the working copy")
        try {
          canvas.drawBitmap(region, null, dest, filter)
        } finally {
          region.recycle()
        }
      }
      else -> throw ShareInputException("Unknown photo kind")
    }
  }

  private fun drawBox(canvas: Canvas, box: JSONObject) {
    val rect = rectOf(box.getJSONObject("rect"))
    val radius = box.getDouble("radius").toFloat()
    val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = box.getDouble("strokeWidth").toFloat()
    }
    val shadow = box.getJSONObject("shadow")
    // The shadow copy first, offset like the on-screen box (002 A-9), then the box in its colour.
    stroke.color = parseCssColor(shadow.getString("color"))
    val offset = RectF(rect)
    offset.offset(shadow.getDouble("dx").toFloat(), shadow.getDouble("dy").toFloat())
    canvas.drawRoundRect(offset, radius, radius, stroke)
    stroke.color = parseCssColor(box.getString("color"))
    canvas.drawRoundRect(rect, radius, radius, stroke)
  }

  private fun drawText(canvas: Canvas, run: JSONObject) {
    val paint = textPaint(run.getString("weight"), run.getBoolean("italic"), run.getDouble("size").toFloat())
    paint.color = parseCssColor(run.getString("color"))
    paint.textAlign = if (run.getString("align") == "right") Paint.Align.RIGHT else Paint.Align.LEFT
    if (!run.isNull("shadow")) {
      val shadow = run.getJSONObject("shadow")
      paint.setShadowLayer(shadow.getDouble("radius").toFloat(), shadow.getDouble("dx").toFloat(), shadow.getDouble("dy").toFloat(), parseCssColor(shadow.getString("color")))
    }
    // The platform shapes the text (BiDi, ligatures); it is never mirrored.
    canvas.drawText(run.getString("text"), run.getDouble("x").toFloat(), run.getDouble("baseline").toFloat(), paint)
  }

  private fun draw(composition: JSONObject, frameRgba: ByteArray): Bitmap {
    val width = composition.getInt("width")
    val height = composition.getInt("height")
    if (width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE) throw ShareInputException("Size ${width}x$height is outside 1..$MAX_SIDE")
    val bitmap = try {
      Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    } catch (e: OutOfMemoryError) {
      throw ShareRenderException(e.message, e)
    }
    try {
      val canvas = Canvas(bitmap)
      canvas.drawColor(parseCssColor(composition.getString("background")))
      drawPhoto(canvas, composition.getJSONObject("photo"), frameRgba, width, height)
      if (!composition.isNull("box")) drawBox(canvas, composition.getJSONObject("box"))
      val bands = composition.getJSONArray("bands")
      for (i in 0 until bands.length()) {
        val band = bands.getJSONObject(i)
        canvas.drawRect(rectOf(band.getJSONObject("rect")), Paint().apply { color = parseCssColor(band.getString("color")) })
      }
      val texts = composition.getJSONArray("texts")
      for (i in 0 until texts.length()) drawText(canvas, texts.getJSONObject(i))
      return bitmap
    } catch (e: CodedException) {
      bitmap.recycle()
      throw e
    } catch (e: OutOfMemoryError) {
      bitmap.recycle()
      throw ShareRenderException(e.message, e)
    } catch (e: Throwable) {
      bitmap.recycle()
      throw ShareRenderException(e.message, e)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("ShareImage")

    // Synchronous: one call per share with every word and character (research §6).
    Function("measureText") { itemsJson: String, sizePx: Double ->
      val items = try {
        JSONArray(itemsJson)
      } catch (e: Throwable) {
        throw ShareInputException(e.message, e)
      }
      val paints = mutableMapOf<String, Paint>()
      List(items.length()) { i ->
        val item = items.getJSONObject(i)
        val weight = item.getString("weight")
        val italic = item.getBoolean("italic")
        val paint = paints.getOrPut("$weight|$italic") { textPaint(weight, italic, sizePx.toFloat()) }
        paint.measureText(item.getString("text")).toDouble()
      }
    }

    // The frame arrives as a ByteArray, copied out of the JS typed array on the JS thread (002 A-43).
    AsyncFunction("composeShareImage") { compositionJson: String, destPath: String, frameRgba: ByteArray ->
      val composition = try {
        JSONObject(compositionJson)
      } catch (e: Throwable) {
        throw ShareInputException(e.message, e)
      }
      val dest = filePath(destPath)
      val part = File(dest.parentFile, "${dest.name}.part")
      val bitmap = draw(composition, frameRgba)
      val drawnWidth = bitmap.width
      val drawnHeight = bitmap.height
      try {
        dest.parentFile?.mkdirs()
        // Bitmap.compress writes no EXIF, GPS or XMP (FR-017).
        FileOutputStream(part).use { out ->
          if (!bitmap.compress(Bitmap.CompressFormat.JPEG, max(0, minOf(100, composition.optInt("quality", 100))), out)) throw ShareWriteException("JPEG encoding failed")
          out.flush()
          out.fd.sync()
        }
        if (dest.exists()) dest.delete()
        if (!part.renameTo(dest)) throw ShareWriteException("Could not rename the share image")
      } catch (e: CodedException) {
        part.delete()
        dest.delete()
        throw e
      } catch (e: Throwable) {
        part.delete()
        dest.delete()
        throw ShareWriteException(e.message, e)
      } finally {
        bitmap.recycle()
      }
      mapOf("width" to drawnWidth, "height" to drawnHeight, "bytes" to dest.length().toInt())
    }
  }
}
