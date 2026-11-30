package com.thomasjbarrerasconsulting.faces.ml

// Golden reference recorder (facebreak-rn research §5.4, A-9). This file lives in the facebreak-rn
// repository and is copied into the native facebreak project's androidTest sources by
// `npm run golden:record`, which deletes it again afterwards. It is the ground truth runner: it
// uses the native app's own TfliteModels, ModelInput, BitmapCropper and ML Kit settings.
//
// Inputs (pushed by golden:record):
//   /data/local/tmp/facebreak-golden/manifest.json   golden/fixtures.manifest.json
//   /data/local/tmp/facebreak-golden/fixtures/...    the fixture PNGs (fixtures/private/)
// Output (pulled by golden:record):
//   files/golden-recorder-output.json in the app's private storage, raw (not canonical) JSON:
//   { runtimeVersion, device, recordedAt, models: { name: sha256 }, outputs: [ { fixtureId, model,
//     level, inputSha256, faceFound, scores: [[label, score], ...] } ] }

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.BitmapCropper
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.FaceClassifierProcessor.Classifier
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.ModelInput
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.TfliteModels
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import org.tensorflow.lite.TensorFlowLite
import java.io.File
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class GoldenReferenceRecorderTest {

    private val inputDir = File("/data/local/tmp/facebreak-golden")

    /** The classifier whose crop BitmapCropper uses for each model (FaceBoundingBoxExpander, A-10). */
    private val cropClassifier = mapOf(
        TfliteModels.AGE to Classifier.DETECT_AGE,
        TfliteModels.ANCESTRY to Classifier.DETECT_ANCESTRY,
        TfliteModels.CHARACTER to Classifier.DETECT_CHARACTER,
        TfliteModels.CHARACTER_FLAWS to Classifier.DETECT_CHARACTER_FLAWS,
        TfliteModels.EMOTIONS to Classifier.DETECT_EMOTIONS,
        TfliteModels.EYEBROWS to Classifier.DETECT_FEATURES,
        TfliteModels.EYE_COLOR to Classifier.DETECT_EYE_COLOR,
        TfliteModels.FACE_FEATURES to Classifier.DETECT_FEATURES,
        TfliteModels.FACE_SHAPE to Classifier.DETECT_FACE_SHAPE,
        TfliteModels.GENDER to Classifier.DETECT_GENDER,
        TfliteModels.HAIR_COLOR to Classifier.DETECT_HAIR_COLOR,
        TfliteModels.HAIR_STYLE to Classifier.DETECT_HAIR_STYLE,
        TfliteModels.HEADWEAR to Classifier.DETECT_FEATURES,
        TfliteModels.JAW to Classifier.DETECT_FEATURES,
    )

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun inputSha256(input: ModelInput): String {
        val buffer = input.buffer
        buffer.rewind()
        val bytes = ByteArray(buffer.remaining())
        buffer.get(bytes)
        buffer.rewind()
        return sha256(bytes)
    }

    private fun modelSha256(context: Context, name: String): String =
        context.assets.open("$name.tflite").use { sha256(it.readBytes()) }

    private fun decode(file: File): Bitmap {
        val options = BitmapFactory.Options().apply {
            inPreferredConfig = Bitmap.Config.ARGB_8888
            inScaled = false
        }
        return requireNotNull(BitmapFactory.decodeFile(file.path, options)) { "could not decode $file" }
    }

    private fun scores(context: Context, model: String, bitmap: Bitmap): Pair<String, JSONArray> {
        val input = ModelInput(bitmap)
        val categories = synchronized(TfliteModels.lock) { TfliteModels.get(context, model).classify(input) }
        val array = JSONArray()
        for (category in categories) array.put(JSONArray().put(category.label).put(category.score.toDouble()))
        return inputSha256(input) to array
    }

    @Test
    fun recordGoldenReferences() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val manifest = JSONObject(File(inputDir, "manifest.json").readText())
        val fixtures = manifest.getJSONArray("fixtures")

        val detector = FaceDetection.getClient(
            FaceDetectorOptions.Builder()
                .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_NONE)
                .setContourMode(FaceDetectorOptions.CONTOUR_MODE_NONE)
                .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_NONE)
                .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                .setMinFaceSize(0.1f)
                .build()
        )

        val models = JSONObject()
        for (name in TfliteModels.ALL) models.put(name, modelSha256(context, name))

        val outputs = JSONArray()
        for (i in 0 until fixtures.length()) {
            val fixture = fixtures.getJSONObject(i)
            val id = fixture.getString("id")
            val level = fixture.getString("level")
            // Still-image fixtures (004) and excluded pipeline fixtures (near-ties) have no golden
            // references (009 FR-015, FR-030).
            if (level == "still" || fixture.has("pipelineExcluded")) continue
            val bitmap = decode(File(File(inputDir, "fixtures"), fixture.getString("file")))
            val fixtureModels = fixture.getJSONArray("models")
            for (m in 0 until fixtureModels.length()) {
                val model = fixtureModels.getString(m)
                val row = JSONObject().put("fixtureId", id).put("model", model).put("level", level)
                if (level == "model") {
                    val (hash, array) = scores(context, model, bitmap)
                    row.put("inputSha256", hash).put("faceFound", true).put("scores", array)
                } else {
                    val faces = Tasks.await(detector.process(InputImage.fromBitmap(bitmap, 0)), 60, TimeUnit.SECONDS)
                    val face = faces.maxByOrNull { it.boundingBox.width() * it.boundingBox.height() }
                    // Face census (009 FR-014): every face found, and the largest two areas.
                    val areas = JSONArray()
                    faces.map { it.boundingBox.width() * it.boundingBox.height() }.sortedDescending().take(2).forEach { areas.put(it) }
                    row.put("faceCount", faces.size).put("faceAreas", areas)
                    if (face == null) {
                        row.put("inputSha256", JSONObject.NULL).put("faceFound", false).put("scores", JSONArray())
                    } else {
                        val classifier = requireNotNull(cropClassifier[model]) { "no crop mode for $model" }
                        val cropped = BitmapCropper.cropBitmap(bitmap, face.boundingBox, classifier)
                        val (hash, array) = scores(context, model, cropped)
                        row.put("inputSha256", hash).put("faceFound", true).put("scores", array)
                    }
                }
                outputs.put(row)
            }
        }
        detector.close()

        val stamp = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
        val result = JSONObject()
            .put("runtimeVersion", TensorFlowLite.runtimeVersion())
            .put("device", "${Build.MODEL} (API ${Build.VERSION.SDK_INT})")
            .put("recordedAt", stamp.format(Date()))
            .put("models", models)
            .put("outputs", outputs)
        File(context.filesDir, "golden-recorder-output.json").writeText(result.toString())
    }
}
