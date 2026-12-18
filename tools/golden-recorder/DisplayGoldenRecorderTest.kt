/*
 * FaceBreak display-text golden recorder (facebreak-rn 003 research §5; contracts/display-goldens.md).
 *
 * Copied into a temporary clone of the native app by `npm run golden:record-display` and run as a
 * Robolectric unit test:
 *   gradlew :app:testDebugUnitTest --tests com.thomasjbarrerasconsulting.faces.ml.DisplayGoldenRecorderTest
 * It reads golden/display/cases.json (FACEBREAK_DISPLAY_CASES or -Dfacebreak.displayCases) and writes
 * the native formatter's lines for every case (FACEBREAK_DISPLAY_OUT or -Dfacebreak.displayOut).
 * Without those settings the test is skipped, so it never runs in the native app's own builds.
 *
 * For each case it sets the Robolectric locale (resources) and Locale.setDefault (NumberFormat), mocks
 * GenderClassifier.isMaleOrGenderNeutral() to the case's form, and calls the native formatter with the
 * inputs sorted the way FaceClassifierProcessor sorts them. Scores are parsed with String.toFloat(),
 * which gives back the exact float32 the case stores.
 */
package com.thomasjbarrerasconsulting.faces.ml

import com.thomasjbarrerasconsulting.faces.kotlin.FaceBreakApplication
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.AgeClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.AncestryClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.CharacterClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.CharacterFlawsClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.ClassificationTracker
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.EyeColorClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.FaceClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.FaceModel
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.FaceShapeClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.GenderClassifier
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.HairColorClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.HairStyleClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.ModelInput
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.PhysicalFeatureClassifierProcessor
import com.thomasjbarrerasconsulting.faces.kotlin.facedetector.TfliteModels
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkObject
import io.mockk.unmockkObject
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.objenesis.ObjenesisStd
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.tensorflow.lite.support.label.Category
import java.io.File
import java.util.Locale

// With the app's resources included (the script sets unitTests.includeAndroidResources in the
// temporary clone), Robolectric 4.11 reads targetSdk 36 from the merged manifest, above the newest
// SDK it supports; resources and formatting do not depend on the SDK level.
@Config(sdk = [34])
@RunWith(RobolectricTestRunner::class)
class DisplayGoldenRecorderTest {

    private fun setting(property: String, env: String): String? =
        System.getProperty(property)?.takeIf { it.isNotBlank() } ?: System.getenv(env)?.takeIf { it.isNotBlank() }

    @Before
    fun setUp() {
        // Real resources: FaceBreakApplication.instance reads strings through the Robolectric
        // application, whose configuration setQualifiers changes per case.
        val app = RuntimeEnvironment.getApplication()
        FaceBreakApplication.instance = app as? FaceBreakApplication ?: FaceBreakApplication().also { wrapper ->
            val attach = android.content.ContextWrapper::class.java.getDeclaredMethod("attachBaseContext", android.content.Context::class.java)
            attach.isAccessible = true
            attach.invoke(wrapper, app)
        }
        mockkObject(TfliteModels)
    }

    @After
    fun tearDown() {
        unmockkObject(TfliteModels)
        Locale.setDefault(Locale.US)
    }

    private fun setLocale(locale: String) {
        if (locale == "es") {
            RuntimeEnvironment.setQualifiers("es")
            Locale.setDefault(Locale("es"))
        } else {
            RuntimeEnvironment.setQualifiers("en-rUS")
            Locale.setDefault(Locale.US)
        }
    }

    /** `[label, score]` pairs in the stored order, scores parsed the way the contract says. */
    private fun categories(vector: JSONArray): MutableList<Category> {
        val list = mutableListOf<Category>()
        for (i in 0 until vector.length()) {
            val pair = vector.getJSONArray(i)
            list.add(Category(pair.getString(0), pair.get(1).toString().toFloat()))
        }
        return list
    }

    private fun sorted(vector: JSONArray): MutableList<Category> = categories(vector).apply { sortByDescending { it.score } }

    private val faceProcessor: FaceClassifierProcessor by lazy { ObjenesisStd().newInstance(FaceClassifierProcessor::class.java) }

    /** FaceClassifierProcessor.extractClassifications (private), as Emotions and Gender use it. */
    @Suppress("UNCHECKED_CAST")
    private fun extractClassifications(outputs: List<Category?>, genderClassifier: GenderClassifier): List<String> {
        val method = FaceClassifierProcessor::class.java.getDeclaredMethod("extractClassifications", List::class.java, GenderClassifier::class.java)
        method.isAccessible = true
        return method.invoke(faceProcessor, outputs, genderClassifier) as List<String>
    }

    private fun fakeModel(name: String, vector: JSONArray?): FaceModel {
        val model = mockk<FaceModel>()
        // FaceModel.classify returns scores in label order, as the stored vector is.
        every { model.classify(any()) } answers { if (vector == null) mutableListOf() else categories(vector) }
        every { TfliteModels.get(any(), name) } returns model
        return model
    }

    private fun linesFor(classifier: String, vectors: JSONObject, genderClassifier: GenderClassifier): List<String> {
        val app = FaceBreakApplication.instance
        return when (classifier) {
            "age" -> AgeClassifierProcessor.extractAgeClassification(sorted(vectors.getJSONArray("AgeModel5")))
            "ancestry" -> AncestryClassifierProcessor.extractAncestryClassifications(sorted(vectors.getJSONArray("AncestryModel9")))
            "character" -> CharacterClassifierProcessor.extractCharacterClassification(
                sorted(vectors.getJSONArray("CharacterModel4")).filter { it.score >= 0.01 }, genderClassifier)
            "character-flaws" -> CharacterFlawsClassifierProcessor.extractCharacterFlawsClassification(
                sorted(vectors.getJSONArray("CharacterFlawsModel3")).filter { it.score >= 0.01 }, genderClassifier)
            // The stored Emotions vector is already native's sorted take(2).
            "emotions" -> extractClassifications(categories(vectors.getJSONArray("EmotionsModel1600")), genderClassifier)
            "gender" -> extractClassifications(sorted(vectors.getJSONArray("GenderModel2")), genderClassifier)
            "eye-color" -> EyeColorClassifierProcessor.extractEyeColorClassification(sorted(vectors.getJSONArray("EyeColorModel3")), genderClassifier)
            "face-shape" -> FaceShapeClassifierProcessor.extractFaceShapeClassifications(sorted(vectors.getJSONArray("FaceShapeModel1000d")), genderClassifier)
            "hair-color" -> HairColorClassifierProcessor.extractHairColorClassification(sorted(vectors.getJSONArray("HairColorModel8")))
            "hair-style" -> HairStyleClassifierProcessor.extractHairStyleClassification(
                sorted(vectors.getJSONArray("HairStyleModel4")).filter { it.score >= 0.05 })
            "physical-features" -> {
                fakeModel(TfliteModels.HEADWEAR, vectors.optJSONArray("HeadwearModel3"))
                fakeModel(TfliteModels.EYEBROWS, vectors.optJSONArray("EyebrowsModel"))
                fakeModel(TfliteModels.JAW, vectors.optJSONArray("JawModel5"))
                fakeModel(TfliteModels.FACE_FEATURES, vectors.optJSONArray("FeaturesFaceModel5"))
                // A fresh tracker: a single sample averages to itself.
                val tracker = ClassificationTracker(5f, FaceClassifierProcessor.Classifier.DETECT_FEATURES)
                PhysicalFeatureClassifierProcessor.extractPhysicalFeatureClassifications(mockk<ModelInput>(relaxed = true), app, tracker)
            }
            else -> throw IllegalArgumentException("unknown classifier $classifier")
        }
    }

    @Test
    fun recordDisplayGoldens() {
        val casesPath = setting("facebreak.displayCases", "FACEBREAK_DISPLAY_CASES")
        val outPath = setting("facebreak.displayOut", "FACEBREAK_DISPLAY_OUT")
        assumeTrue("display golden recording not requested", casesPath != null && outPath != null)

        val cases = JSONObject(File(casesPath!!).readText()).getJSONArray("cases")
        val outputs = JSONArray()
        var failures = 0
        for (i in 0 until cases.length()) {
            val case = cases.getJSONObject(i)
            val locale = case.getString("locale")
            val form = case.getString("form")
            setLocale(locale)
            val genderClassifier = mockk<GenderClassifier>()
            every { genderClassifier.isMaleOrGenderNeutral() } returns (form != "feminine")
            val result = JSONObject()
                .put("id", case.getString("id"))
                .put("classifier", case.getString("classifier"))
                .put("locale", locale)
                .put("form", form)
            try {
                result.put("nativeLines", JSONArray(linesFor(case.getString("classifier"), case.getJSONObject("vectors"), genderClassifier)))
            } catch (e: Throwable) {
                // Recorded as an error: the conversion script refuses to write goldens with errors.
                failures++
                result.put("nativeLines", JSONArray()).put("error", "${e.javaClass.name}: ${e.message}")
            }
            outputs.put(result)
        }
        val raw = JSONObject()
            .put("jdk", System.getProperty("java.version"))
            .put("recordedAt", java.time.Instant.now().toString())
            .put("errors", failures)
            .put("outputs", outputs)
        File(outPath!!).apply { parentFile?.mkdirs() }.writeText(raw.toString(1))
    }
}
