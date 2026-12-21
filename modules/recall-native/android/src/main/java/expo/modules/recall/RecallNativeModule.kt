package expo.modules.recall

import android.app.ActivityManager
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.os.PersistableBundle
import android.os.Process
import android.view.WindowManager
import android.os.Build
import androidx.annotation.RequiresApi
import com.google.mlkit.common.MlKit
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

class RecallNativeModule : Module() {
  private val requests = ConcurrentHashMap<String, Job>()
  private var screenProtected = false
  private var observed: Context? = null

  // The RN memoryWarning event is iOS-only. Forward system pressure on
  // older Android releases and UI-hidden/background callbacks on newer ones.
  private val pressure = object : ComponentCallbacks2 {
    override fun onConfigurationChanged(config: Configuration) = Unit
    @Deprecated("Compatibility callback for older Android devices")
    override fun onLowMemory() = sendEvent("memoryWarning")
    override fun onTrimMemory(level: Int) {
      @Suppress("DEPRECATION")
      if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) sendEvent("memoryWarning")
    }
  }

  private fun memoryStatus(required: Long): String {
    val manager = appContext.reactContext?.getSystemService(ActivityManager::class.java)
    if (!Process.is64Bit() || manager == null) return "unsupported"
    val memory = ActivityManager.MemoryInfo()
    manager.getMemoryInfo(memory)
    if (memory.totalMem < required) return "unsupported"
    return if (memory.lowMemory || memory.availMem - memory.threshold < required) "low-memory" else "ready"
  }

  private fun stopObservingPressure() {
    observed?.unregisterComponentCallbacks(pressure)
    observed = null
  }

  private fun applyScreenPrivacy() {
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread {
      if (Build.VERSION.SDK_INT >= 33) activity.setRecentsScreenshotEnabled(false)
      if (screenProtected) {
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
    }
  }

  private fun supported(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < 26) return false
    return try {
      @Suppress("DEPRECATION")
      context.packageManager.getApplicationInfo("com.google.android.aicore", 0).enabled
    } catch (_: Exception) {
      false
    }
  }

  override fun definition() = ModuleDefinition {
    Name("RecallNative")
    Events("memoryWarning")
    OnStartObserving("memoryWarning") {
      if (observed == null) {
        observed = appContext.reactContext?.applicationContext
        observed?.registerComponentCallbacks(pressure)
      }
    }
    OnStopObserving("memoryWarning") { stopObservingPressure() }
    OnActivityEntersForeground { applyScreenPrivacy() }
    Function("protectScreen") { enabled: Boolean ->
      screenProtected = enabled
      applyScreenPrivacy()
    }
    // Tell supporting keyboards and the system clipboard UI to mask previews.
    AsyncFunction("copyPrivate") { text: String ->
      val service = appContext.reactContext?.getSystemService(ClipboardManager::class.java)
      val clip = ClipData.newPlainText("Recall", text)
      clip.description.extras = PersistableBundle().apply {
        putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
      }
      service?.setPrimaryClip(clip)
      service != null
    }
    Function("modelCapacity") { memoryStatus(750_000_000L) }
    Function("dialogueCapacity") { memoryStatus(3_650_000_000L) }
    AsyncFunction("availability") Coroutine { locale: String ->
      val context = appContext.reactContext?.applicationContext
      if (context == null || Build.VERSION.SDK_INT < 26 || !supported(context)) {
        "unsupported"
      } else if (Locale.forLanguageTag(locale).language != "en") {
        // Use English only on this path. Other locales can use a local download.
        "unsupported-language"
      } else {
        withContext(Dispatchers.Default) {
          withTimeoutOrNull(3500) { Nano.status(context) } ?: "busy"
        }
      }
    }
    AsyncFunction("generate") Coroutine { id: String, prompt: String, limit: Int ->
      val context = appContext.reactContext?.applicationContext
      if (context == null || Build.VERSION.SDK_INT < 26 || !supported(context)) {
        mapOf("status" to "unsupported")
      } else if (prompt.length > 6000 || limit !in 1..256) {
        mapOf("status" to "invalid")
      } else coroutineScope {
        val job = async(Dispatchers.Default) { Nano.respond(context, prompt, limit) }
        requests[id] = job
        try {
          job.await()
        } catch (_: CancellationException) {
          mapOf("status" to "cancelled")
        } finally {
          requests.remove(id, job)
        }
      }
    }
    AsyncFunction("cancel") { id: String -> requests.remove(id)?.cancel(); Unit }
    OnDestroy {
      stopObservingPressure()
      requests.values.forEach { it.cancel() }
      requests.clear()
    }
  }
}

// Keep the API-26 classes out of the module's startup path.
@RequiresApi(26)
private object Nano {
  private var initialized = false

  @Synchronized private fun initialize(context: Context) {
    if (!initialized) {
      MlKit.initialize(context.applicationContext)
      initialized = true
    }
  }

  private fun readiness(status: Int) = when (status) {
    FeatureStatus.AVAILABLE -> "ready"
    FeatureStatus.DOWNLOADABLE -> "needs-download"
    FeatureStatus.DOWNLOADING -> "downloading"
    else -> "unsupported"
  }

  suspend fun status(context: Context): String = try {
    initialize(context)
    val model = Generation.getClient()
    try {
      readiness(model.checkStatus())
    } finally {
      model.close()
    }
  } catch (e: CancellationException) {
    throw e
  } catch (_: Exception) {
    "unavailable"
  }

  suspend fun respond(context: Context, prompt: String, limit: Int): Map<String, String> {
    return try {
      initialize(context)
      val model = Generation.getClient()
      try {
        val status = readiness(model.checkStatus())
        if (status != "ready") return mapOf("status" to status)
        val request = generateContentRequest(TextPart(prompt)) {
          temperature = 0.0f
          maxOutputTokens = limit
        }
        val result = model.generateContent(request).candidates.firstOrNull()?.text.orEmpty()
        if (result.isBlank()) mapOf("status" to "refused")
        else mapOf("status" to "ready", "text" to result)
      } finally {
        model.close()
      }
    } catch (e: CancellationException) {
      throw e
    } catch (_: Exception) {
      // Never propagate a vendor exception that could contain the prompt.
      mapOf("status" to "unavailable")
    }
  }
}
