package expo.modules.recall

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

internal typealias VoiceSignal = (String, String, String?) -> Unit

// One audio owner, on the main looper. Stop natively on lifecycle or route
// changes, including while the JS thread is suspended by the lock screen.
class RecallVoiceModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var playback: OfflinePlayback? = null
  private var dictation: OfflineDictation? = null
  private var owner: String? = null
  private var audio: AudioManager? = null
  private var devices = emptySet<Int>()
  private var observed: Context? = null
  private var foreground = true

  private val focus = AudioManager.OnAudioFocusChangeListener { change ->
    if (change < 0) main.post { interrupt() }
  }
  private val receiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) { routeChanged() }
  }
  private val changes = object : AudioDeviceCallback() {
    override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>) = checkRoute()
    override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>) = checkRoute()
  }
  private fun checkRoute() {
    val current = audio?.getDevices(AudioManager.GET_DEVICES_ALL)?.map { it.id }?.toSet()
    if (current != null && current != devices) {
      devices = current
      routeChanged()
    }
  }
  private fun routeChanged() {
    owner?.let(::release)
    if (observed != null) sendEvent("voice", mapOf("type" to "route"))
  }
  private fun context(): Context? = appContext.reactContext?.applicationContext
  private fun output(): OfflinePlayback? {
    val ctx = context() ?: return null
    return playback ?: OfflinePlayback(ctx, ::event).also { playback = it }
  }
  private fun canRecord(ctx: Context): Boolean = Build.VERSION.SDK_INT >= 31 &&
    runCatching { SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx) }.getOrDefault(false)

  // Keep route observation through transcript review, model generation and
  // the quiet gap. No audio focus or microphone is held between requests.
  private fun observe(ctx: Context): AudioManager? {
    audio?.let { return it }
    val service = ctx.getSystemService(AudioManager::class.java) ?: return null
    audio = service
    try {
      ContextCompat.registerReceiver(ctx, receiver, IntentFilter().apply {
        addAction(Intent.ACTION_SCREEN_OFF)
        addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
      }, ContextCompat.RECEIVER_NOT_EXPORTED)
      observed = ctx
      devices = service.getDevices(AudioManager.GET_DEVICES_ALL).map { it.id }.toSet()
      service.registerAudioDeviceCallback(changes, main)
    } catch (_: Exception) { unobserve(); return null }
    return service
  }

  private fun unobserve() {
    owner?.let(::release)
    runCatching { observed?.unregisterReceiver(receiver) }
    observed = null
    runCatching { audio?.unregisterAudioDeviceCallback(changes) }
    audio = null
    devices = emptySet()
  }

  @Suppress("DEPRECATION")
  private fun acquire(ctx: Context, id: String, recording: Boolean): Boolean {
    if (!foreground || appContext.currentActivity == null ||
        ctx.getSystemService(KeyguardManager::class.java)?.isKeyguardLocked == true ||
        ctx.getSystemService(PowerManager::class.java)?.isInteractive != true) return false
    if (owner != null) interrupt()
    val service = observe(ctx) ?: return false
    val gain = if (recording) AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE
      else AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
    if (service.requestAudioFocus(focus, AudioManager.STREAM_MUSIC, gain) !=
        AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false
    owner = id
    return true
  }

  @Suppress("DEPRECATION")
  private fun release(id: String) {
    if (id != owner) return
    owner = null
    playback?.stop()
    dictation?.close()
    dictation = null
    audio?.abandonAudioFocus(focus)
  }

  private fun event(id: String, type: String, value: String?) {
    if (id != owner) return
    if (type in setOf("interrupted", "error", "transcript", "done")) release(id)
    val data = mutableMapOf("id" to id, "type" to type)
    if (value != null) data[if (type == "error") "reason" else "text"] = value
    sendEvent("voice", data)
  }
  private fun interrupt() { owner?.let { event(it, "interrupted", null) } }

  override fun definition() = ModuleDefinition {
    Name("RecallVoice")
    Events("voice")
    OnStartObserving("voice") { main.post { context()?.let(::observe) } }
    OnStopObserving("voice") { main.post { unobserve() } }
    OnActivityEntersForeground { foreground = true }
    OnActivityEntersBackground {
      foreground = false
      main.post { interrupt() }
    }
    OnDestroy {
      main.post {
        unobserve()
        playback?.close()
        playback = null
      }
    }
    AsyncFunction("voices") { promise: Promise ->
      val speaker = output()
      if (speaker == null) promise.resolve(emptyList<String>())
      else speaker.voices { list -> promise.resolve(list) }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("supported") { _: String ->
      if (context()?.let(::canRecord) == true) "ready" else "no-recognizer"
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("listen") { id: String, locale: String ->
      val ctx = context()
      when {
        ctx == null || Build.VERSION.SDK_INT < 31 || !canRecord(ctx) -> "no-recognizer"
        ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.RECORD_AUDIO) !=
          android.content.pm.PackageManager.PERMISSION_GRANTED -> "denied"
        !acquire(ctx, id, true) -> "busy"
        else -> {
          val mic = OfflineDictation(ctx, id, ::event)
          dictation = mic
          val status = mic.start(locale)
          if (status != "ready") release(id)
          status
        }
      }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("speak") { id: String, text: String, voice: String, rate: Double ->
      val ctx = context()
      val speaker = output()
      when {
        ctx == null || speaker == null -> "no-voice"
        !acquire(ctx, id, false) -> "busy"
        else -> {
          val status = speaker.start(id, text, voice, rate)
          if (status != "ready") release(id)
          status
        }
      }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("finish") { id: String -> id == owner && dictation?.finish() == true }
      .runOnQueue(Queues.MAIN)
    AsyncFunction("pause") { id: String -> id == owner && playback?.pause() == true }
      .runOnQueue(Queues.MAIN)
    AsyncFunction("resume") { id: String -> id == owner && playback?.resume() == true }
      .runOnQueue(Queues.MAIN)
    Function("stop") { id: String -> main.post { release(id) }; Unit }
  }
}
