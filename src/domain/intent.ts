import { residenceQuery } from './residence.ts';
type Kind = 'social' | 'ask' | 'recap' | 'save' | 'followup' | 'correct' | 'remove' | 'clarify';
export type Message = { kind: Kind; text: string; explicit?: boolean };
const thanks =
  /^(?:thanks?(?: you)?(?: po| a lot| so much| for that| again| very much)?|thank you(?: po| so much| very much| for that)?|ty|tysm|thx|(?:maraming )?salamat(?: po| sa iyo| sa tulong)?)(?:[, ]+recall)?$/iu;
const hello =
  /^(?:h+i+|h+e+l+o+|hey+|hiya|greetings|good (?:morning|afternoon|evening)|magandang (?:araw|umaga|hapon|gabi)|mabuhay|uy|yo)(?: there| po| naman)?(?:[, ]+recall)?$/iu;
const how =
  /^(?:how (?:are you(?: doing| today)?|do you feel)|how['’]?s it going|what['’]?s up|what are you doing|(?:ka|ku)musta(?: ka)?(?: na)?(?: po)?|ayos ka lang|hello there)$/iu;
const okay =
  /^(?:ok(?:ay)?(?: lang| po| thanks)?|fine|i(?: am|['’]m) (?:good|fine|ok(?:ay)?|tired|bored|doing well)|great|all right|alright|nice|good|cool|awesome|got it|haha+|lol|sure|sounds good|sige(?: po)?|ayos|ang galing|walang anuman|you['’]re welcome|😊|👍|🙏|❤️|🙂)$/iu;
const bye =
  /^(?:bye(?: bye)?(?: po)?|good(?:bye| night)(?: po)?|see you(?: later)?|take care|paalam|ingat(?: ka)?|hanggang sa muli)$/iu;
const help =
  /^(?:help(?: me)?|what can you do|who are you|what['’]?s your name|how do(?:es)? (?:you|this|recall) work|ano(?: ang|ng) (?:kaya mong gawin|pangalan mo)|sino ka)$/iu;
const greeting = /^(?:hello|hi|hey|uy)(?: recall| there| po)?[!,.\s]+/iu;
const filipino =
  /\b(?:salamat|nakatira|naninirahan|taga|po|ka|ang|mga|gusto|mahilig|hilig|nasa|aking|kanyang|mabuhay|magandang|uy|ingat|paalam|sige|ano|anong|kumusta|kamusta|hay|lang|ayos|ng|galing|mo|ikaw|ako|ko|nasaan|nasan|saan|kailan|natin|namin|niya|pumunta|kahapon|kasama|sino|akin|kanina|kagabi)\b/iu;
export const usesFilipino = (text: string) => filipino.test(text);
export function socialReply(input: string) {
  const text = input.trim().replace(/[!?.…,\s]+$/gu, '');
  const tl = usesFilipino(text);
  const rest = text.replace(greeting, '');
  if (
    /^(?:how about you|are you there|how was your day|what about you|and you|how have you been)$/iu.test(
      rest,
    )
  )
    return 'I’m here. What would you like to talk about?';
  if (
    /^(?:i (?:am|feel)|i['’]m) (?:just )?(?:testing|fine|good|alright|ok(?:ay)?|bored|tired|exhausted|happy|sad|great)(?: today| right now)?(?:,? thanks)?$/iu.test(
      rest,
    )
  )
    return /tired|exhausted|sad/iu.test(rest)
      ? 'I’m listening. Want to tell me about your day?'
      : 'Thanks for letting me know.';
  if (
    /^(?:you (?:are|were) (?:nice|great|awesome|amazing|helpful)|i love you|ang galing mo|thanks? (?:so much )?for (?:your |the )?help|salamat sa tulong)$/iu.test(
      rest,
    )
  )
    return tl ? 'Salamat! Nandito lang ako.' : 'Thank you! I’m glad to help.';
  if (/^(?:can you help me|what is your name)$/iu.test(rest))
    return 'I’m Recall. Tell me something to remember, or ask me about a note.';
  if (thanks.test(text) || thanks.test(rest)) return tl ? 'Walang anuman!' : 'You’re welcome!';
  if (how.test(rest))
    return tl
      ? 'Ayos lang ako. Kumusta ka?'
      : 'I’m here and ready to listen. How’s your day going?';
  if (hello.test(text)) return tl ? 'Kumusta! Ano’ng nasa isip mo?' : 'Hi! What’s on your mind?';
  if (bye.test(text))
    return tl ? 'Ingat! Nandito lang ako.' : 'Take care. I’ll be here when you’re back.';
  if (okay.test(text))
    return tl ? 'Sige. Nandito lang ako.' : 'I’m here if you’d like to talk or remember something.';
  if (help.test(rest))
    return tl
      ? 'Ako si Recall. Puwede akong magtanda ng mga detalye at hanapin ang mga tala mo rito sa device.'
      : 'I’m Recall. I can save details, find your notes, or recap a day. Try “Remember that my keys are in the top drawer.”';
}

const save =
  /^(?:(?:please |can you |could you )?(?:remember(?: this)?(?: for me)?(?: that)?|save(?: this)?(?: memory| note| for me)?(?: that)?|note(?: to self| this)?(?: that)?|make a note(?: of| that)?|don['’]t forget(?: that)?)|(?:paki[- ]?)?(?:tandaan|i-?save|save|itala)(?: mo)?(?: ito)?(?: na)?)(?:\s*[:,-]\s*|\s+)/iu;
const remove =
  /^(?:(?:please|can you|could you)\s+)?(?:forget|delete|erase|remove|burahin|kalimutan|tanggalin)(?: mo)?(?:\s+|$)/iu;
const edit =
  /^(?:(?:please|can you|could you)\s+)?(?:actually|correction|no[, ]+i meant|i meant|make that|update|change|edit|correct|fix|palitan|itama|baguhin|mali pala|ang ibig kong sabihin)(?: mo)?(?:\s*[:,—-]\s*|\s+|$)/iu;
const recall =
  /^(?:nasaan|nasan|asan|saan|san|(?:anu[ -])?ano(?:ng)?|(?:nung |noong )?(?:kailan|kelan)|(?:nung|noong) pumunta ako (?:doon|dun)|sino(?:ng)?|hanapin|paano|alin|magkano|bakit|where|when|what|who|whose|why|how|which|did|do|does|are|is|was|were|have|has|had|may i|can you|could you|would you|find|search|recall|show|list|tell me|remind me|about|from (?:our|my|the) .+ chat|in (?:our|my|the) .+ chat|and (?:what|where|when|who)|and (?:her|him|there|then)|the last time)\b/iu;
const summary =
  /\b(?:summary|summari[sz]e|recap|highlights|roundup|buod|ibuod|i-?summari[sz]e)\b/iu;
const followup =
  /^(?:i (?:was|went|did it) with|we were with|(?:kasama|kasama rin) (?:ko|namin|si|sina|ang)|(?:he|she|they|it|siya) (?:was|were|is|had|also|went|came|bought|likes|prefers)|(?:and|also|then|at|pati|tapos) (?:i|we|he|she|they|ako|kami|bumili|nag\w+)|(?:add|append) (?:that|this|to)|with (?:my|our) |(?:that|it) was (?:with|in|at|on)|(?:i|we) also )\b/iu;
const assertion =
  /^(?:(?:i|we|my|our|the|a|an|si|sa|ang|yung|ako|kami|nasa|ito|nandito|nandoon|mayroon|may|kasama|nag\p{L}+|nag-\p{L}+|bumili|kumain|pumunta|nakatira|naninirahan|iniwan|nilagay|ipinarada|inilagay|nakita|nakipagkita|nakaparada|nakalagay|dumaan|namili|nanood|nagluto|kahapon|kagabi|kanina|today|yesterday|this morning|last (?:week|night|month|weekend|\w+day))\b.+|.+\s(?:is|are|was|were|lives|resides|nakatira|naninirahan|likes|loves|prefers|wants|visited|went|has|nasa|ay|gusto|mahilig|ang)\s.+|.+:\s*\S.+)$/iu;

export function message(input: string): Message {
  const text = input.trim();
  if (socialReply(text)) return { kind: 'social', text };
  const stripped = text.replace(greeting, '');
  if (/^(?:do that|yes|no|oo|hindi|never mind)[.!?]*$/iu.test(stripped))
    return { kind: 'clarify', text };
  if (remove.test(stripped)) return { kind: 'remove', text: stripped.replace(remove, '').trim() };
  if (
    /^(?:it|that) (?:was|happened) (?:yesterday|today|last |on |this |two weeks ago|kahapon|kagabi|nung |noong )/iu.test(
      stripped,
    ) &&
    !stripped.endsWith('?')
  )
    return { kind: 'correct', text: stripped };
  if (edit.test(stripped)) return { kind: 'correct', text: stripped.replace(edit, '').trim() };
  if (save.test(stripped)) {
    const body = stripped.replace(save, '').trim();
    if (
      /^(?:what|where|who|when|how|which|if|saan|kailan|sino|(?:anu[ -])?ano(?:ng)?)\b/iu.test(
        body,
      ) &&
      !/^remember\s*:/iu.test(stripped)
    )
      return { kind: 'ask', text: body };
    if (body && !/^(?:this|it|that)$/iu.test(body))
      return { kind: 'save', text: body, explicit: true };
    return { kind: 'clarify', text };
  }
  if (
    summary.test(stripped) &&
    (!/^my\b/iu.test(stripped) ||
      /^my (?:daily|weekly|monthly|day|week|month) (?:recap|summary|highlights|roundup)\b/iu.test(
        stripped,
      ))
  )
    return { kind: 'recap', text: stripped };
  if (stripped.endsWith('?') || recall.test(stripped) || residenceQuery(stripped))
    return { kind: 'ask', text: stripped };
  if (followup.test(stripped)) return { kind: 'followup', text: stripped };
  if (assertion.test(stripped)) return { kind: 'save', text: stripped };
  return { kind: 'clarify', text };
}

export function actionLabel(kind: Kind) {
  switch (kind) {
    case 'ask':
      return 'Search memories';
    case 'recap':
      return 'Request recap';
    case 'save':
      return 'Save memory';
    case 'correct':
    case 'remove':
    case 'followup':
      return 'Review change';
    default:
      return 'Send message';
  }
}
