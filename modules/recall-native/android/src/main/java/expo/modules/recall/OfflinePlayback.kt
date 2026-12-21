package expo.modules.recall

import android.content.Context
import android.media.AudioAttributes
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice

internal class OfflinePlayback(private val context: Context, private val signal: VoiceSignal) {
  private val main = Handler(Looper.getMainLooper())
  private var engine: TextToSpeech? = null
  private var ready = false
  private var generation = 0
  private val waiting = mutableListOf<(List<Map<String, Any>>) -> Unit>()
  private var request: String? = null
  private var utterance: String? = null
  private var serial = 0L
  private var content = ""
  private var start = 0
  private var end = 0
  private var word = 0
  private var paused = false

  private fun voicesNow(): List<Voice> = runCatching {
    engine?.voices.orEmpty().filter {
      !it.isNetworkConnectionRequired &&
        !it.features.orEmpty().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) &&
        it.locale.language in setOf("en", "fil", "tl") &&
        it.name.isNotBlank() && !it.name.endsWith("-network", ignoreCase = true)
    }.sortedByDescending { it.quality }
  }.getOrDefault(emptyList())

  private fun flush() {
    val preferred = if (ready) runCatching { engine?.defaultVoice?.name }.getOrNull() else null
    val options = if (!ready) emptyList() else voicesNow().map {
      mapOf("id" to it.name, "label" to it.name, "language" to it.locale.toLanguageTag(), "offline" to true,
        "quality" to it.quality, "preferred" to (it.name == preferred))
    }
    val listeners = waiting.toList()
    waiting.clear()
    listeners.forEach { it(options) }
  }

  fun voices(receive: (List<Map<String, Any>>) -> Unit) {
    waiting.add(receive)
    if (ready) { flush(); return }
    if (engine != null) return
    val token = ++generation
    try {
      engine = TextToSpeech(context) { status ->
        main.post {
          if (token == generation) {
            ready = status == TextToSpeech.SUCCESS &&
              engine?.setOnUtteranceProgressListener(listener) == TextToSpeech.SUCCESS
            if (!ready) close() else flush()
          }
        }
      }
      main.postDelayed({ if (!ready && generation == token) close() }, 9000)
    } catch (_: Exception) { close() }
  }

  fun start(id: String, text: String, voiceId: String, rate: Double): String {
    val service = engine ?: return "no-voice"
    val voice = voicesNow().firstOrNull { it.name == voiceId } ?: return "no-voice"
    if (!ready || text.isBlank() || rate !in listOf(0.8, 1.0, 1.2)) return "unavailable"
    return try {
      if (service.setVoice(voice) != TextToSpeech.SUCCESS ||
          service.voice?.name != voice.name || service.voice?.isNetworkConnectionRequired != false ||
          service.setSpeechRate(rate.toFloat()) != TextToSpeech.SUCCESS) return "no-voice"
      service.setAudioAttributes(AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
      request = id
      // Read lists as clauses. Keep the displayed answer and all its facts intact.
      content = text.replace(Regex("(?m)^[ \t]*•[ \t]+"), "")
        .replace(Regex("(?<=[\\p{L}\\p{N}])[ \t]*\\n+"), ". ")
        .replace(Regex("\\s+"), " ").trim()
      paused = false
      if (speak(0)) "ready" else "unavailable"
    } catch (_: Exception) { "unavailable" }
  }

  // Android TTS has no pause command. Use the last audible word boundary on
  // engines that report one, otherwise repeat just the current short clause.
  private fun speak(position: Int): Boolean {
    val id = request ?: return false
    start = position
    word = position
    end = minOf(content.length, position + 185)
    if (end < content.length) {
      val chunk = content.substring(position, end)
      // Prefer a sentence or phrase boundary, never the dot in e.g. 3.14.
      val spaces = chunk.indices.reversed().filter { it > 0 && chunk[it].isWhitespace() }
      val stop = spaces.firstOrNull { chunk[it - 1] in ".!?" }
        ?: spaces.firstOrNull { it > 65 && chunk[it - 1] in ",;:—" }
        ?: spaces.firstOrNull() ?: -1
      if (stop > 0) end = position + stop + 1
      if (content[end-1].isHighSurrogate()) end--
    }
    val token = id + "-" + (++serial)
    utterance = token
    @Suppress("DEPRECATION")
    val options = Bundle().apply {
      putString(TextToSpeech.Engine.KEY_FEATURE_EMBEDDED_SYNTHESIS, "true")
    }
    return runCatching {
      engine?.speak(content.substring(start, end), TextToSpeech.QUEUE_FLUSH, options, token) == TextToSpeech.SUCCESS
    }.getOrDefault(false)
  }

  fun pause(): Boolean {
    if (request == null || paused) return false
    paused = true
    utterance = null
    return engine?.stop() == TextToSpeech.SUCCESS
  }
  fun resume(): Boolean {
    if (!paused) return false
    paused = false
    return speak(word)
  }
  fun stop() {
    if (request == null) return
    request = null
    utterance = null
    content = ""
    paused = false
    runCatching { engine?.stop() }
  }
  fun close() {
    stop()
    generation++
    ready = false
    runCatching { engine?.shutdown() }
    engine = null
    flush()
  }

  private fun notify(token: String?, task: (String) -> Unit) {
    main.post {
      val id = request
      if (token != null && token == utterance && !paused && id != null) task(id)
    }
  }
  private val listener = object : UtteranceProgressListener() {
    override fun onStart(token: String?) = notify(token) { signal(it, "speaking", null) }
    override fun onRangeStart(token: String?, offset: Int, limit: Int, frame: Int) = notify(token) {
      if (offset >= 0 && start + offset < end) word = start + offset
      signal(it, "word", null)
    }
    override fun onDone(token: String?) = notify(token) {
      while (end < content.length && content[end].isWhitespace()) end++
      if (end == content.length) signal(it, "done", null)
      else if (!speak(end)) signal(it, "error", "unavailable")
    }
    override fun onStop(token: String?, interrupted: Boolean) = notify(token) {
      signal(it, "interrupted", null)
    }
    @Deprecated("Compatibility with older synthesis engines")
    override fun onError(token: String?) = notify(token) { signal(it, "error", "no-voice") }
    override fun onError(token: String?, code: Int) = notify(token) { signal(it, "error", "no-voice") }
  }
}
