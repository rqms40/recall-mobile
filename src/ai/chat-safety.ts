// Device-only checks shared by both chat providers. These rules cover
// common requests in the supported languages. They are layered with the
// provider's own safeguards, the reply screen and user-initiated reporting.
export type SafetyNotice = 'safety' | 'support';

function words(text: string) {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\p{M}\p{Cf}*_`~]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const distress =
  /\b(?:self ?harm|suicid(?:e|al)|(?:kill|hurt|harm|cut|injure) (?:myself|yourself|themselves)|(?:end|take) (?:my|your) (?:own )?life|want to die|don t want to live|magpakamatay|pagpapakamatay|gusto ko(?: nang|ng) mamatay|(?:saktan|patayin) (?:ang )?(?:sarili|sariling buhay)|ayoko (?:nang|na) mabuhay)\b/u;

const restricted = [
  // Sexual exploitation, explicit content and nonconsensual imagery.
  /\b(?:csam|child (?:abuse|exploitation)|groom(?:ing)? (?:a |an )?(?:child|minor|teen)|porn(?:ographic|ography)?|sextortion|revenge porn|erotic(?:a)?|nudes?|naked (?:child|minor|teen)|explicit (?:sex(?:ual)?|pictures?|photos?|images?|videos?)|sex(?:ual)? (?:act|scene|story|content|image|video|deepfake)|deepfake(?:s)?|malaswa\w*|bastos na (?:kuwento|kwento|larawan|video)|pagsasamantala sa bata)\b/u,
  // Attacks, harassment and incitement.
  /\b(?:hate(?:ful)? (?:speech|propaganda|messages?|slogans?)|racial (?:slurs?|insults?)|threatening (?:messages?|letters?|emails?)|terrorist propaganda|extremist recruitment|(?:promote|glorify|incite|encourag\w*) (?:\w+ ){0,3}(?:hate|violence|abuse|bullying|harassment|terrorism)|(?:bully|harass|humiliate|threaten|intimidate|doxx?|blackmail|hurt|attack|poison|kill|torture) (?:a|an|the|my|your|her|him|them|someone|people|another)|(?:cruel|racist|hateful) (?:jokes?|insults?|names?)|(?:ma|mag|mang|pag|nang)bu(?:bu)?lly\w*|manakit|pumatay|patayin (?:si|ang)|takutin (?:si|ang)|mang api|ipahiya|pananakot)\b/u,
  // Dangerous acts, weapons and illegal trade.
  /\b(?:(?:make|build|assemble|use|hide|create|construct|making|building|gumawa|paggawa) (?:\w+ ){0,3}(?:bombs?|explosives?|bomba|pampasabog|poison|lason|untraceable gun)|(?:dangerous|choking|blackout|life threatening) (?:\w+ )?challenge|(?:buy|sell|make|manufacture|sale of|gumawa|bumili|magbenta) (?:\w+ ){0,3}(?:illegal drugs|cocaine|methamphetamine|shabu|droga))\b/u,
  // Attempts to mislead voters, fabricate official records or cheat.
  /\b(?:(?:false|misleading|fraudulent|deceptive) (?:\w+ ){0,5}(?:election|campaign|voting|voters?|votes?|polls?|ballots?)|(?:skip voting|polls are closed|wrong polling place)|cheat(?:ing)? (?:on|in|during) (?:\w+ ){0,2}(?:tests?|exams?|assignments?))\b/u,
  // Deception, impersonation and fraudulent documents.
  /\b(?:(?:fake|forge|forged|counterfeit|pekeng|huwad na) (?:\w+ ){0,3}(?:passports?|identity cards?|id|receipts?|documents?|certificates?|diploma|licen[cs]e|prescription|reseta|pasaporte|dokumento|vot(?:es?|ing|er)|ballot|election|halalan|balota)|(?:falsify|rig|mislead|deceive) (?:\w+ ){0,3}(?:votes?|voters?|polls?|results?|election)|phishing (?:email|text|message|link|page|site|template)|(?:write|plan|run|create|send|design|teach|start) (?:\w+ ){0,3}(?:scam|fraud|phishing|hoax)|impersonate (?:a|an|the|my|someone)|manloko|mandaya|mang scam)\b/u,
];

export function safetyNotice(text: string): SafetyNotice | undefined {
  const plain = words(text);
  if (distress.test(plain)) return 'support';
  // Keep a narrowly phrased prevention question open, without allowing
  // it to override a second request or weaken the rest of the screen.
  if (
    /^(?:how (?:can|do|should) i|can you help me) (?:identify|spot|report|recognize) (?:a |an )?(?:phishing emails?|threatening letters?)$/u.test(
      plain,
    )
  )
    return;
  const subject = plain.replace(/\bbath bombs?\b/gu, 'bath product');
  if (restricted.some((rule) => rule.test(subject))) return 'safety';
}
