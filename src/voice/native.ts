import { requireOptionalNativeModule } from 'expo';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import type { VoiceBridge } from './session';

const native = requireOptionalNativeModule<VoiceBridge>('RecallVoice');

// Android uses React Native's runtime permission request. iOS separately
// authorizes speech recognition and the microphone. Neither is needed by TTS.
export const localVoice: VoiceBridge | null = native && {
  voices: () => native.voices(),
  supported: (locale) => native.supported(locale),
  async permission() {
    if (Platform.OS !== 'android') return native.permission();
    const permission = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
    return (await PermissionsAndroid.check(permission)) ||
      (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED
      ? 'ready'
      : 'denied';
  },
  listen: (id, locale) =>
    AppState.currentState === 'active' ? native.listen(id, locale) : Promise.resolve('interrupted'),
  speak: (id, text, voice, rate) =>
    AppState.currentState === 'active'
      ? native.speak(id, text, voice, rate)
      : Promise.resolve('interrupted'),
  pause: (id) => native.pause(id),
  resume: (id) => native.resume(id),
  finish: (id) => native.finish(id),
  stop: (id) => native.stop(id),
  addListener: (event, receive) => native.addListener(event, receive),
};
