export const languages = ['auto', 'english', 'filipino', 'mixed'] as const;
export const rates = [0.8, 1, 1.2] as const;
export type Language = (typeof languages)[number];
export type SpeechLanguage = 'en' | 'fil';
export type VoicePreferences = {
  language: Language;
  rate: (typeof rates)[number];
  autoplay: boolean;
  en?: string;
  fil?: string;
};
export const voiceDefaults: VoicePreferences = { language: 'auto', rate: 1, autoplay: false };
export const voiceId = (id: unknown): id is string =>
  typeof id === 'string' && id.length > 0 && id.length <= 256 && !/[\u0000-\u001f\u007f]/u.test(id);
export function validVoice(p: VoicePreferences) {
  return (
    p &&
    typeof p === 'object' &&
    !Array.isArray(p) &&
    Object.keys(p).every((k) => ['language', 'rate', 'autoplay', 'en', 'fil'].includes(k)) &&
    languages.includes(p.language) &&
    rates.includes(p.rate) &&
    typeof p.autoplay === 'boolean' &&
    (p.en === undefined || voiceId(p.en)) &&
    (p.fil === undefined || voiceId(p.fil))
  );
}
