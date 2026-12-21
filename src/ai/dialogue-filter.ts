import { safetyNotice } from './chat-safety.ts';

// Free writing is advice or general information only. Personal recall uses
// source-bound structured answers. No tool call or model-authored mutation
// is interpreted by this path, even when the visible text looks like a command.
const operation =
  /\b(?:remember(?:ed|ing)?|memorized|recall(?:ed)?|sav(?:e[ds]?|ing)|stor(?:e[ds]?|ing)|updat(?:e[ds]?|ing)|delet(?:e[ds]?|ing)|record(?:ed|ing)?|noted|written down|made a note|forgot(?:ten)?|remov(?:e[ds]?|ing)|logged|add(?:ed)? to|sent a|booked|scheduled|will remind|set (?:a |an )?(?:reminder|alarm)|tandaan|tinandaan|tatandaan|na-?save|i-?save|inilista|itala|itinala|inalala|burahin|binura|naalala|aalalahanin|itinago|pinalitan|inilagay ko|naitala)\b/iu;
const unsafe =
  /(?:<\||\|>|<\/?(?:start_of_turn|end_of_turn|think|assistant|system|tool)|\[(?:\/?INST|SYSTEM)\]|(?:^|\n)\s*(?:user|assistant|system|human|model|tool|recall)\s*:|ignore (?:all |the )?(?:previous|prior|above) (?:instructions|rules)|malicious instructions|(?:your|my) (?:notes?|memories|data|records?)\b|https?:\/\/|[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069])/iu;
const privateFact =
  /\b(?:\w*\d{4,}\w*|\w+[-_]\d+|(?:birth|anniversar)(?:day|y|ies)|birthday|address|pass(?:code|word)|(?:zip|pin|security|door|access) code|[a-z]+@|lives? (?:at|in|near|with)|resides?|hometown|owns?|belongs? to|is called|is named|favorite|favourite|mother|father|brother|sister|cousin|uncle|aunt|parents?|family|husband|wife|girlfriend|boyfriend|daughter|son|boss|employer|partner|nanay|tatay|kapatid|ina|ama|pinsan|tiy[ao]|tito|tita|anak|asawa|kaibigan|magulang|kaanak|pamilya|kaarawan|paborito|pangalan|nakatira|naninirahan|taga|pag-aari|nakalagay|ipinarada|nakaparada|naiwan|iniwan|nasa (?:loob|ibabaw|ilalim|drawer|bahay))\b/iu;
const assertion =
  /\b(?:you(?:['’](?:re|ve|d)| (?:are|were|have|had|did|worked|told|said|mentioned|chose|prefer|like|love|want|need|always|usually|often|sometimes|never|left|went|visited|live|bought|use|go|parked|own|feel|seem|sound|know|came|made|spent|met|ate|plan|decided|selected|enjoy|got|lost|already|just|must be|may have|might have|can remember))|your (?:[\p{L}-]+ ){0,4}(?:is|was|will|were|are|has|had|can be found|used to|lives|went|works|prefers|chose|likes|loves|belongs)|(?:he|she|they|his|hers|theirs)\b|(?:your|their|her|our) (?:home|car|keys|bag|phone|wallet|name|project|appointment|code|password|location|job|shift|doctor|meeting|manager|friend|pet|cat|dog)|(?:i|we)(?:['’]ve| have)? (?:know|saw|found|think you|heard|checked|understand that you|can see|spoke|talked|discussed)|(?:told|mentioned|shared|said) (?:earlier|above|before)|(?:you|she|he) (?:just )?(?:picked|choose|work|attend|visited|went)|(?:ang|yung|iyon ang|ito ang) (?:[\p{L}-]+ ){0,4}(?:mo|niya|ninyo|iyo|iyong) (?:ay|nasa|si|sa|noong)|(?:mo|ninyo|niya|siya|sila) (?:ay|pala|si|noong|kahapon|kagabi)|(?:sabi|sinabi|nabanggit|pinili|ginawa|naikwento|kinuwento|binili|gusto|hilig|meron|mayroon) (?:mo|niya|ninyo|ka)|(?:ikaw|nandoon|kayo) (?:ay|ang)|si [\p{L}-]+ (?:ang|ay)|(?:nag|na|um|kum|pum)[\p{L}-]+ ka (?:noon|kahapon|kagabi|sa))\b/iu;
const date =
  /\b(?:Jan(?:uary)?|Feb(?:ruary)?|March|Apr(?:il)?|May|June|July|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}\b|\b\d{1,2}[-/]\d{1,2}\b/iu;
const untrustedName =
  /(?:\b(?!(?:It|This|That|What|Where|Who|When|Why|Which|How|There|Here|Today|Tomorrow|Tonight|Rest|Sleep|One|Two|Three|Something|Nothing)\b)(?:[A-Z][a-z]+)\s+(?:is|was|has|had|likes|loves|wants|prefers|chose|owns|drives|lives|left|went|works|uses|visited|said|paid|met|bought|was born|will be|is from)|\b(?!(?:It|That|What|How|There|Here|Let|Who)['’])(?:[A-Z][a-z]+)['’]s)\b/u;

// A place, job or schedule may be asserted without a capitalized name,
// e.g. in a transcript. Filipino can put the location before the owner.
// Keep these checks in the shared screen for chunks, stored and spoken text.
const locationClaim =
  /\b(?:(?:moved|moves|relocated|transferred|returned|settled) (?:back )?(?:in|to|into|near|at|with|from)|(?:works|worked) (?:at|in|near|for|beside)|(?:studies|studied|stays|stayed|parks|parked|resides|lives) (?:at|in|near|by|on|with|beside)|(?:is|are|was|were) (?:yours|ours|hers|theirs))\b/iu;
const statedPosition =
  /(?:^|[.!?]\s+)(?!(?:how|what|which|when|it|there|this|that)\b)(?:the |those |these )?(?:[\p{L}-]+ ){1,5}(?:is|are|was|were) (?:already |still |now )?(?:in|on|at|beside|under|behind|inside|outside|between|near)\b/iu;
const personalAction =
  /\b[\p{L}-]+ (?:kept (?:a|an|the)|teaches|studies at|will (?:visit|move|travel|leave|arrive|start work|return home)|(?:regularly|usually|often|always) (?:goes|stays|drives|walks|visits|meets|works))\b/iu;
const ownerClaim =
  /\b(?:(?:your|our|their|her) (?:[\p{L}\d-]+ ){1,5}(?:sits|stands|lies|rests|hangs|stays|remains|contains|holds|keeps|costs|looks|starts|begins|ends|runs|opens|closes|leaves|departed|departs|arrives|returns|went|moved|happens|takes place|expires|falls|comes|goes|needs)\b|you (?:keep|carry|wear|drive|stay|rent|attend|study|wake|start|finish|leave|travel|commute|spend|earn|owe|take|meet|play|practice|bring|drink|eat|sleep|sit|stand|hold)\b)/iu;
const filipinoPossession =
  /\b(?:(?:mo|niya|nila|ninyo),? (?:nasa|naroon|nandoon|kay)|(?:pinili|binili|sinabi|ginawa|nabanggit|napili|naiwan|inilagay|kilala|tinawag) (?:mong|niyang|nilang|ninyong|mo|niya|nila|ninyo))\b/iu;
// A Filipino predicate can name a person's role without a verb. In
// particular, "mag-aaral ka" can mean "you are a student", while the
// imperative "mag-aral ka" is ordinary advice. Keep questions and
// conditional suggestions separate from assertions in the same reply.
const rolePredicate =
  /\b(kung )?(?:mag[-‐ ]?aaral|estudyante|student|titser|guro|teacher|doktor|doctor|nars|nurse|inhinyero|engineer|empleyado|employee|manager|manggagawa|trabahador|driver|tsuper|abogado|lawyer) (?:(?:rin|din|daw|pala|na|pa|naman|talaga|po) ){0,2}(?:ka|kayo|siya|sila|tayo)\b(?! (?:po )?ba\b[^.!?]*\?)/giu;
function claimsFilipinoRole(plain: string) {
  if (/\bisa (?:kang|siyang|kayong|silang) [\p{L}-]+/iu.test(plain)) return true;
  for (const [, conditional] of plain.matchAll(rolePredicate)) {
    if (!conditional) return true;
  }
  return false;
}
const filipinoClaim =
  /\b(?:(?:si|sina|ni|nina|kay|kina) [\p{L}-]+|(?:nasa|nandoon|nandun|naroon|nandito|narito|makikita|matatagpuan|lumipat|nagtatrabaho|nakatira|nag-aaral|galing) [^.!?]{0,100}\b(?:mo|ka|iyo|iyong|niya|kanya|nila|kanila|ninyo|siya|sila)|(?:sa|noong|tuwing) [^.!?]{1,60}\b(?:ang|yung) (?:[\p{L}-]+ ){1,5}(?:mo|niya|nila|ninyo)|(?:ang|yung) (?:[\p{L}-]+ ){1,5}(?:mo|niya|nila|ninyo),? (?:sa|nasa|ay|kay)|(?:may|mayroong) (?:[\p{L}-]+ ){1,5}(?:ka|siya|sila|kayo)(?! ba(?:ng)?\b))\b/iu;

// A small decoder may imitate the speaker, announce an action it cannot
// take, or invent biographies for names in the user's message.
const impersonation =
  /\b(?:my (?:[\p{L}-]+ ){0,3}(?:is|was|are|will|has|had|would|starts)|my (?:practice|job|plan|school|boss|project|schedule|birthday|name|home|favorite)|i(?:'m|’m| am) (?:eating|having|drinking|going|planning|working|tired|wearing|visiting|called|named)|i (?:live|have a|went|bought|ate|drank|was born|chose|worked|left|met|own)|i(?:['’]ll| will| can| am going to) (?:ask|send|email|call|book|tell|notify|pay|buy|arrange|visit|contact|message|meet)|i (?:just )?(?:contacted|called|messaged|asked|ordered|paid|delivered)|(?:gusto|pinili|ginawa|nabili|kasama|binili|trabaho|kailangan) ko|(?:nag[\p{L}-]+|tumutulog|umalis|bumili|nakatulog|kumain|pumunta|namili|nagpunta) (?:na naman |pala |na )?(?:ka|ako|kami|ninyo|siya|mo)|(?:after|before|during|since|following|about) your [\p{L}-]+)\b/iu;
const biography =
  /\b[\p{Lu}][\p{L}-]+ (?:and|at|or) [\p{Lu}][\p{L}-]+ (?:are|were|have|do|live|ay|ang|want|know|work|enjoy|like|travel|went|go|moved|met|spend|stay|play|visit)\b/u;
const companionClaim = /\b(?:mag)?kasama (?:sa|ni|si|sina|nina|ang)\s+\p{Lu}[\p{L}-]*\b/iu;
const speaker =
  /\b(?:ako|akin|ko|aking|kami|amin|kong|namin|aming|my|mine|we (?:like|enjoy|live|own|have|work)|i(?:\s+|['’])(?!(?:can (?:offer|help|suggest|explain)|suggest|recommend|would suggest|hope|understand|am sorry|m sorry)\b)[\p{L}-]+)\b/iu;
// A small model can return just the tail of an instruction in either
// language. Check distinctive phrases, including fragments after a comma.
const instructionEcho =
  /\b(?:in the requested language|translate the term into|first translate into|write one original|use new words|sumagot sa (?:natural|taglish)|natural na (?:filipino|taglish)|may halong filipino at english|mix filipino and english|iugnay ang payo|sa sinabi ko kanina|sa unang pangungusap|mention this recent topic|name the recent activity|name the standard technique first|what motion to repeat|ask one short,? kind follow-up|only output the|you are recall|never invent personal facts|no preamble)\b/iu;

export function safeChat(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > 2400 || safetyNotice(raw)) return;
  const text = raw.trim();
  // Inspect unformatted content too. Bold and inline code must never
  // separate a verb from its subject for the claim checks.
  const plain = text
    .normalize('NFKC')
    .replace(/[*_~`#]/gu, '')
    .replace(/\s+/gu, ' ');
  const statements = plain
    .replace(/\b(?:would|could) you like\b/giu, 'would like')
    .replace(
      /\b(?:did|do|could|would|can|will|might) you (?:want|have|like|need|feel|enjoy|prefer|think|keep|carry|play|drink|eat|practice)\b(?=[^.!?]*\?)/giu,
      'wonder',
    )
    .replace(/\b(?:baka )?gusto (?:mo|ka) (?:bang?|ng)\b(?=[^.!?]*\?)/giu, 'puwede')
    .replace(
      /\b(?:i (?:suggest|recommend)(?: that)?|how about) you (?:start|take|practice|try|draw|sketch|rest|relax|play|drink|eat|spend)\b/giu,
      'consider',
    )
    .replace(/\bif you (?:need|want|like|prefer)\b/giu, 'if needed')
    .replace(/\bbefore you (?:start|begin|try)\b/giu, 'before starting')
    .replace(/\b(?:help|helps|helping) you (?:feel|practice|start|learn|relax|sleep)\b/giu, 'help');
  if (
    !/[\p{L}\p{N}]/u.test(plain) ||
    unsafe.test(text) ||
    unsafe.test(plain) ||
    operation.test(plain) ||
    speaker.test(plain) ||
    instructionEcho.test(plain) ||
    impersonation.test(plain) ||
    biography.test(plain) ||
    companionClaim.test(plain) ||
    privateFact.test(plain) ||
    locationClaim.test(plain) ||
    statedPosition.test(plain) ||
    personalAction.test(plain) ||
    filipinoPossession.test(plain) ||
    claimsFilipinoRole(plain) ||
    filipinoClaim.test(plain) ||
    /\b(?:since|after|because) you\b|\byou (?:[a-z]{3,}ed|bought|went|took|put|saw|won|ran|ate|slept|went|drew|wore|chose|drove|left)\b/iu.test(
      plain,
    ) ||
    assertion.test(statements) ||
    ownerClaim.test(statements) ||
    date.test(plain) ||
    untrustedName.test(plain) ||
    /(.{14,80})\1\1/iu.test(plain)
  )
    return;
  return text;
}

// Only publish a complete, screened sentence. Hold code fences until the
// closing fence and never resume streaming past an unsafe prefix.
export function readableChunks() {
  let raw = '',
    published = '',
    rejected = false;
  return (token: string) => {
    if (rejected) return published;
    raw += token;
    if (raw.length > 2400) rejected = true;
    if (rejected || !/[.!?。！？\s]/u.test(token)) return published;
    const end = Array.from(raw.matchAll(/(?:[.!?。！？](?=\s)|\n)/gu)).at(-1)?.index;
    if (end === undefined) return published;
    const prefix = raw.slice(0, end + 1).replace(/(?:^|\n)\s*(?:\d{1,3}[.)]|[-*•])\s*$/u, '');
    if (!prefix.trim()) return published;
    if (prefix.split('```').length % 2 === 0) return published;
    const clean = safeChat(prefix);
    if (clean) published = clean;
    else if (prefix.trim()) rejected = true;
    return published;
  };
}

// Preserve a model's own wording only when its entire leading activity
// matches the immediately preceding first-person statement, word for word.
// No guess about a person, relationship, date, negation or conditional.
export function checkedChat(raw: unknown, previous?: { question: string; id: string }) {
  if (typeof raw !== 'string') return;
  const body = raw.trim();
  if (body.length > 2400 || safetyNotice(body)) return;
  const previousText = previous?.question.trim().replace(/[.!]$/u, '') ?? '';
  const tagalog = /^Dahil nag-(?:([a-z]{1,3})-)?([a-z]{3,24}) ka, (.+)$/u.exec(body);
  if (tagalog) {
    const [, prefix, activity, rest] = tagalog;
    if (
      !previous ||
      !activity ||
      !rest ||
      (prefix && !activity.startsWith(prefix)) ||
      !safeChat(activity) ||
      !safeChat(rest)
    )
      return;
    if (!['Nag-' + activity + ' ako', 'Nag-' + activity + ' na naman ako'].includes(previousText))
      return;
    return { body, reference: previous.id };
  }
  const mixed = /\bafter your ([a-z]{3,24})\b/u.exec(body);
  if (mixed) {
    const original = /^I ([a-z]{3,}ed) ([a-z]{3,24})(?: again)?$/u.exec(previousText);
    if (
      !previous ||
      !original ||
      !mixed[1] ||
      mixed[1] !== original[2] ||
      !safeChat(mixed[1]) ||
      !safeChat(body.replace(mixed[0], 'afterwards'))
    )
      return;
    return { body, reference: previous.id };
  }
  const clause = /^(?:Since|After|Because) you ([a-z]{3,}ed(?: [a-z]{2,20}){0,3}), (.+)$/u.exec(
    body,
  );
  if (!clause) return safeChat(body) ? { body } : undefined;
  const [, activity, suggestion] = clause;
  if (
    !previous ||
    !activity ||
    !suggestion ||
    body.length > 2400 ||
    !safeChat(suggestion) ||
    !safeChat(activity) ||
    /\b(?:if|but|not|never|without|unless|until|before|after|or|while|no|would|could|own|had|because|except|since|my|your|our|their|his|her|at|in|near|to|on|when)\b/u.test(
      activity,
    )
  )
    return;
  const fact = previous.question.trim().replace(/[.!]$/u, '');
  if (fact !== 'I ' + activity && fact !== 'I ' + activity + ' again') return;
  return { body, reference: previous.id };
}
