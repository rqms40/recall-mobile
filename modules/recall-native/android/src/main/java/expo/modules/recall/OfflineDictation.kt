package expo.modules.recall

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.annotation.RequiresApi
import java.util.Locale

// No general purpose recognizer and no model-download request. In particular,
// a preference for offline operation alone is not sufficient.
@RequiresApi(31)
internal class OfflineDictation(
  private val context: Context,
  private val id: String,
  private val signal: VoiceSignal
) : RecognitionListener {
  private var recognizer: SpeechRecognizer? = null

  fun start(locale: String): String {
    if (Locale.forLanguageTag(locale).language !in setOf("en", "fil", "tl")) return "no-language"
    return try {
      val local = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
      recognizer = local
      local.setRecognitionListener(this)
      val request = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        // Some on-device engines send final words only as segment results.
        // End a turn on silence. Older engines may still use onResults.
        if (Build.VERSION.SDK_INT >= 33) {
          putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION,
            RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS)
          // The service reads an Int extra. Android Bundle will not coerce Long.
          putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500)
        }
      }
      if (Build.VERSION.SDK_INT >= 33) checkInstalled(local, request, locale)
      else local.startListening(request)
      "ready"
    } catch (_: SecurityException) { "denied" }
    catch (_: Exception) { "no-recognizer" }
  }

  @RequiresApi(33)
  private fun checkInstalled(local: SpeechRecognizer, intent: Intent, locale: String) {
    local.checkRecognitionSupport(intent, context.mainExecutor, object : RecognitionSupportCallback {
      override fun onSupportResult(support: RecognitionSupport) {
        if (local !== recognizer) return
        val languages = support.installedOnDeviceLanguages
        val wanted = Locale.forLanguageTag(locale).language
        val match = languages.firstOrNull { it.equals(locale, ignoreCase = true) }
          ?: languages.firstOrNull {
            val language = Locale.forLanguageTag(it.replace('_', '-')).language
            language == wanted || (wanted == "fil" && language == "tl")
          }
        if (match == null) { signal(id, "error", "no-language"); return }
        try {
          local.startListening(intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, match))
        } catch (_: SecurityException) { signal(id, "error", "denied") }
        catch (_: Exception) { signal(id, "error", "no-recognizer") }
      }
      override fun onError(error: Int) {
        if (local === recognizer) signal(id, "error", failure(error))
      }
    })
  }
  private fun failure(error: Int) = when (error) {
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "denied"
    SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE, SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED -> "no-language"
    SpeechRecognizer.ERROR_RECOGNIZER_BUSY, SpeechRecognizer.ERROR_AUDIO -> "busy"
    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "empty"
    // A session can be cut short after reporting live words. Do not
    // imply the on-device engine disappeared, or submit a partial result.
    SpeechRecognizer.ERROR_CLIENT, SpeechRecognizer.ERROR_SERVER_DISCONNECTED -> "interrupted"
    else -> "no-recognizer"
  }
  override fun onReadyForSpeech(params: Bundle?) = signal(id, "listening", null)
  override fun onBeginningOfSpeech() = signal(id, "listening", null)
  override fun onEndOfSpeech() = signal(id, "finishing", null)
  override fun onError(error: Int) = signal(id, "error", failure(error))
  private fun first(data: Bundle?): String? =
    data?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
  override fun onResults(results: Bundle?) = signal(id, "transcript", first(results))
  override fun onSegmentResults(segmentResults: Bundle) = signal(id, "segment", first(segmentResults))
  override fun onEndOfSegmentedSession() = signal(id, "transcript", null)
  override fun onPartialResults(results: Bundle?) = signal(id, "partial", first(results))
  override fun onRmsChanged(rmsdB: Float) = Unit
  override fun onBufferReceived(buffer: ByteArray?) = Unit
  override fun onEvent(eventType: Int, params: Bundle?) = Unit

  fun finish(): Boolean = runCatching {
    val current = recognizer ?: return false
    current.stopListening()
    true
  }.getOrDefault(false)
  fun close() {
    val local = recognizer ?: return
    recognizer = null
    runCatching { local.cancel() }
    runCatching { local.destroy() }
  }
}
