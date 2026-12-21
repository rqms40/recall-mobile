import AVFoundation
import ExpoModulesCore
import Speech
import UIKit

public final class RecallVoiceModule: Module {
  @MainActor private lazy var audio = PhoneAudio { [weak self] event in
    self?.sendEvent("voice", event)
  }

  public func definition() -> ModuleDefinition {
    Name("RecallVoice")
    Events("voice")
    AsyncFunction("voices") { () -> [[String: Any]] in
      MainActor.assumeIsolated { PhoneAudio.voices().map {
        ["id": $0.identifier, "label": $0.name, "language": $0.language, "offline": true]
      }}
    }.runOnQueue(.main)
    AsyncFunction("supported") { (locale: String) -> String in
      MainActor.assumeIsolated { PhoneAudio.recognizer(locale) == nil ? "no-language" : "ready" }
    }.runOnQueue(.main)
    AsyncFunction("permission") { () async -> String in
      await PhoneAudio.authorize()
    }
    AsyncFunction("listen") { (id: String, locale: String) -> String in
      MainActor.assumeIsolated { self.audio.listen(id, locale: locale) }
    }.runOnQueue(.main)
    AsyncFunction("speak") { (id: String, text: String, voice: String, rate: Double) -> String in
      MainActor.assumeIsolated { self.audio.speak(id, text: text, voice: voice, rate: rate) }
    }.runOnQueue(.main)
    AsyncFunction("pause") { (id: String) -> Bool in
      MainActor.assumeIsolated { self.audio.pause(id) }
    }.runOnQueue(.main)
    AsyncFunction("resume") { (id: String) -> Bool in
      MainActor.assumeIsolated { self.audio.resume(id) }
    }.runOnQueue(.main)
    AsyncFunction("finish") { (id: String) -> Bool in
      MainActor.assumeIsolated { self.audio.finish(id) }
    }.runOnQueue(.main)
    Function("stop") { (id: String) in
      Task { @MainActor in self.audio.stop(id) }
    }
    OnDestroy {
      Task { @MainActor in self.audio.close() }
    }
  }
}

@MainActor
private final class PhoneAudio: NSObject, AVSpeechSynthesizerDelegate {
  private let signal: ([String: String]) -> Void
  private var owner: String?
  private var utterance: AVSpeechUtterance?
  private let speaker = AVSpeechSynthesizer()
  private let session = AVAudioSession.sharedInstance()
  private var engine: AVAudioEngine?
  private var listener: SFSpeechRecognizer?
  private var recognition: SFSpeechRecognitionTask?
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var silence: DispatchWorkItem?
  private var observers: [NSObjectProtocol] = []

  init(signal: @escaping ([String: String]) -> Void) {
    self.signal = signal
    super.init()
    speaker.usesApplicationAudioSession = true
    speaker.delegate = self
    let center = NotificationCenter.default
    for name in [UIApplication.willResignActiveNotification, UIApplication.didEnterBackgroundNotification,
                 UIApplication.protectedDataWillBecomeUnavailableNotification,
                 AVAudioSession.interruptionNotification, AVAudioSession.mediaServicesWereResetNotification,
                 AVAudioSession.routeChangeNotification] {
      observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
        if name == AVAudioSession.routeChangeNotification {
          let value = (note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? NSNumber)?.uintValue
          guard let value, let reason = AVAudioSession.RouteChangeReason(rawValue: value),
                [.oldDeviceUnavailable, .newDeviceAvailable, .override, .noSuitableRouteForCategory,
                 .routeConfigurationChange].contains(reason) else { return }
        } else if name == AVAudioSession.interruptionNotification {
          let value = (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? NSNumber)?.uintValue
          guard value == AVAudioSession.InterruptionType.began.rawValue else { return }
        }
        MainActor.assumeIsolated {
          if name == AVAudioSession.routeChangeNotification ||
             name == AVAudioSession.interruptionNotification ||
             name == AVAudioSession.mediaServicesWereResetNotification {
            self?.routeChanged()
          } else {
            self?.interrupt()
          }
        }
      })
    }
  }

  static func voices() -> [AVSpeechSynthesisVoice] {
    AVSpeechSynthesisVoice.speechVoices().filter { voice in
      let language = voice.language.split(separator: "-").first?.lowercased() ?? ""
      if #available(iOS 17.0, *), voice.voiceTraits.contains(.isPersonalVoice) { return false }
      return ["en", "fil", "tl"].contains(language)
    }
  }
  static func recognizer(_ code: String) -> SFSpeechRecognizer? {
    let candidates = code == "fil-PH" ? ["fil-PH", "tl-PH"] : [code]
    for locale in candidates {
      guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: locale)),
            recognizer.supportsOnDeviceRecognition else { continue }
      return recognizer
    }
    return nil
  }

  static func authorize() async -> String {
    guard UIApplication.shared.applicationState == .active else { return "interrupted" }
    let status: SFSpeechRecognizerAuthorizationStatus = await withCheckedContinuation { next in
      SFSpeechRecognizer.requestAuthorization { next.resume(returning: $0) }
    }
    guard status == .authorized else { return "denied" }
    guard UIApplication.shared.applicationState != .background else { return "interrupted" }
    let granted: Bool = await withCheckedContinuation { next in
      AVAudioSession.sharedInstance().requestRecordPermission { next.resume(returning: $0) }
    }
    return granted ? "ready" : "denied"
  }
  private func emit(_ type: String, _ value: String? = nil) {
    guard let id = owner else { return }
    var event = ["id": id, "type": type]
    if let value { event[type == "error" ? "reason" : "text"] = value }
    if ["done", "error", "transcript", "interrupted"].contains(type) { stop(id) }
    signal(event)
  }

  private func interrupt() { if owner != nil { emit("interrupted") } }
  // A completed transcript has no owner while the user reviews it or a
  // model prepares an answer. Cancel automatic continuation in that gap.
  private func routeChanged() {
    if let owner { stop(owner) }
    signal(["type": "route"])
  }
  private var available: Bool {
    UIApplication.shared.applicationState == .active && UIApplication.shared.isProtectedDataAvailable
  }
  func speak(_ id: String, text: String, voice: String, rate: Double) -> String {
    guard available else { return "interrupted" }
    guard let choice = Self.voices().first(where: { $0.identifier == voice }),
          !text.isEmpty, [0.8, 1.0, 1.2].contains(rate) else { return "no-voice" }
    interrupt()
    owner = id
    do {
      try session.setCategory(.playback, mode: .spokenAudio)
      try session.setActive(true)
    } catch { stop(id); return "busy" }
    let phrase = AVSpeechUtterance(string: text)
    phrase.voice = choice
    phrase.rate = AVSpeechUtteranceDefaultSpeechRate * Float(rate)
    utterance = phrase
    speaker.speak(phrase)
    return "ready"
  }

  func pause(_ id: String) -> Bool { owner == id && speaker.pauseSpeaking(at: .immediate) }
  func resume(_ id: String) -> Bool { available && owner == id && speaker.continueSpeaking() }
  private nonisolated func progress(_ phrase: AVSpeechUtterance, _ type: String) {
    Task { @MainActor [weak self] in
      guard let self, self.utterance === phrase else { return }
      self.emit(type)
    }
  }
  nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didStart u: AVSpeechUtterance) { progress(u, "speaking") }
  nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didContinue u: AVSpeechUtterance) { progress(u, "speaking") }
  nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { progress(u, "done") }
  nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) { progress(u, "interrupted") }
  nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange, utterance: AVSpeechUtterance) {
    progress(utterance, "word")
  }

  func listen(_ id: String, locale: String) -> String {
    guard available else { return "interrupted" }
    guard SFSpeechRecognizer.authorizationStatus() == .authorized,
          session.recordPermission == .granted else { return "denied" }
    guard let local = Self.recognizer(locale), local.isAvailable,
          local.supportsOnDeviceRecognition else { return "no-language" }
    interrupt()
    owner = id
    do {
      try session.setCategory(.record, mode: .measurement)
      try session.setActive(true)
      let input = AVAudioEngine()
      let source = input.inputNode
      let format = source.outputFormat(forBus: 0)
      guard format.sampleRate > 0, format.channelCount > 0 else { stop(id); return "busy" }
      let stream = SFSpeechAudioBufferRecognitionRequest()
      stream.requiresOnDeviceRecognition = true
      stream.shouldReportPartialResults = true
      stream.taskHint = .dictation
      listener = local
      request = stream
      recognition = local.recognitionTask(with: stream) { [weak self] result, error in
        let text = result?.bestTranscription.formattedString
        let final = result?.isFinal == true
        let failed = error != nil
        Task { @MainActor [weak self] in
          guard let self, self.owner == id else { return }
          if final { self.emit("transcript", text); return }
          if failed { self.emit("error", "empty"); return }
          guard let text, self.engine != nil else { return }
          self.emit("partial", text)
          self.silence?.cancel()
          let finish = DispatchWorkItem { [weak self] in
            MainActor.assumeIsolated { _ = self?.finish(id) }
          }
          self.silence = finish
          DispatchQueue.main.asyncAfter(deadline: .now() + 1.7, execute: finish)
        }
      }
      // Forward PCM only to the on-device request. No temporary audio file.
      source.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
        stream.append(buffer)
      }
      engine = input
      input.prepare()
      try input.start()
      emit("listening")
      return "ready"
    } catch { stop(id); return "busy" }
  }

  private func finishInput() {
    silence?.cancel()
    silence = nil
    guard let engine else { return }
    engine.stop()
    engine.inputNode.removeTap(onBus: 0)
    self.engine = nil
    request?.endAudio()
  }
  func finish(_ id: String) -> Bool {
    guard id == owner, request != nil else { return false }
    finishInput()
    emit("finishing")
    return true
  }
  func stop(_ id: String) {
    guard id == owner else { return }
    owner = nil
    if utterance != nil {
      utterance = nil
      speaker.stopSpeaking(at: .immediate)
    }
    finishInput()
    recognition?.cancel()
    recognition = nil
    request = nil
    listener = nil
    try? session.setActive(false, options: .notifyOthersOnDeactivation)
  }
  func close() {
    if let owner { stop(owner) }
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    observers.removeAll()
  }
}
