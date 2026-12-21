import { safetyNotice } from './chat-safety.ts';
import type { Library, Turn } from '../domain/memory.ts';
import { localClock } from '../domain/dates.ts';
import { message, usesFilipino } from '../domain/intent.ts';
import { residenceQuery } from '../domain/residence.ts';
import { scopeOf } from '../domain/scope.ts';
import { usableTurn, type Dialogue } from '../domain/dialogue.ts';
import type { Retrieval } from '../search/index.ts';
import { ask, type Evidence } from './rag.ts';
import {
  bounded,
  dialogueBudget,
  ModelError,
  transcript,
  transcriptBytes,
  type ChatMessage,
  type DialogueRequest,
  type Provider,
  type ModelKind,
} from './provider.ts';
import { readableChunks, safeChat, checkedChat } from './dialogue-filter.ts';

const resetTopic =
  /^(?:new topic|change (?:the )?(?:subject|topic)|different (?:topic|question)|switch topics|unrelated|ibang (?:tanong|usapan|paksa)(?: naman)?|iba naman|bagong paksa)\b/iu;
const personalQuestion =
  /\b(?:my|our|mine|his|her|their|theirs|i (?:say|do|go|leave|keep|buy|like|want|put|park|tell|work|save|visit|live|stay|meet|choose|pick|pay|spend|own|have)|did i|have i|do i (?:have|like|live|keep|own|work)|where i|who i|remember|saved|memory|memories|notes?|birthday|favorite|favourite|belongs? to|hometown|nakati(?:ra|rang)|paborito|niya|aming|ating|aking|akin|kanino|tala|nasa(an)?|sino (?:si|ang)|si [\p{L}-]+|ni [\p{L}-]+|kelan|kailan|ko (?:ulit|noon|ba)|(?:project|name|pangalan|binili|inilagay|iniwan|pinili|proyekto|kasama|isinulat|susi|bag|wallet|ipinarada|kaibigan) ko)\b|\b(?:what|who|when|where|which|whose|how old) (?:does|did|do|is|are|was|were|has|will) (?:[\p{Lu}][\p{L}-]+)\b|['’]s (?:age|name|birthday|mother|father|family|work|job|home|address|wife|son|daughter|friend|school|favorite|preferences?|likes?|plans?|car|bag)\b/u;
const advice =
  /^(?:how (?:can|could|should|do) (?:i|we) (?:rest|relax|unwind|prepare|cook|draw|feel|make|write|plan|start|improve|learn|create|change|save time|fold|sleep)|how (?:can|could) (?:i|we)\b|paano (?:ako|kami|ko|mag|ba)|what (?:can|could|should) (?:i|we)\b|ano (?:ang )?(?:puwede|pwede|maaari) (?:kong|ko|nating)|any ideas|(?:can you |please )?(?:give me|suggest|recommend|help me))\b/iu;
// A short first-person constraint can introduce a separate request for
// suggestions. Never skip an earlier question or a residence lookup.
function askingForIdeas(text: string) {
  if (advice.test(text)) return true;
  const request =
    /^(?:(?:i|we) (?:only )?have|may|mayroon|meron)\b[^.?!？]{1,160}[.!]\s+(.+)$/iu.exec(text)?.[1];
  return !!request && advice.test(request);
}
const pronoun = /\b(?:he|she|his|her|hers|they|them|their|siya|niya|kaniya|kanya|nila)\b/iu;
const referencing =
  /\b(?:did i (?:just )?(?:say|mention|choose|pick|select|tell|decide)|what did i (?:say|choose|want|just)|(?:kulay|ano|anong).*(?:pinili|sinabi|nabanggit) ko|what (?:drink|day|color|colour) did i|which .+ did i|you just heard|in this chat|sa usapan natin)\b/iu;
const correction =
  /^(?:correction|actually|i meant|no,|rather|mali pala|ang ibig kong sabihin|it should be|pala)\b/iu;

export function dialogueStyle(text: string) {
  const fil =
    usesFilipino(text) ||
    /\b(?:pagod|paano|makapag\w+|tandaan|mali|pala|pinili|kahit|asul|pula|mag\w+|sina|ulit|naman|tinapay|itlog|kumain|masaya|gabi|puwede|pwede)\b/iu.test(
      text,
    );
  if (!fil) return 'English';
  return /\b(?:i|we|you|the|what|how|which|why|when|where|tonight|again|any|ideas|please|weekend|work|project|birthday|late|quiet|fridays?|coffee|tea|fold|paper|fan|change|topic|hello|thanks|today|after|break|help|time|rest|good|can|should|feel|need)\b/iu.test(
    text,
  )
    ? 'Taglish'
    : 'Filipino';
}
export const chatLocale = (text: string) => (dialogueStyle(text) === 'English' ? 'en' : 'fil-PH');

function cleanTopic(text: string) {
  if (!resetTopic.test(text)) return text;
  return text.replace(resetTopic, '').replace(/^(?:[,.!?:—]+| - )?\s*/u, '') || text;
}
function systemMessage(text: string): ChatMessage {
  const style = dialogueStyle(text);
  const language =
    style === 'Filipino'
      ? 'Sumagot sa natural na Filipino lamang.'
      : style === 'Taglish'
        ? 'Sumagot sa natural na Taglish. Mix Filipino and English in the same sentence.'
        : 'Answer in English.';
  const topic = cleanTopic(text);
  if (/^(?:what (?:is|does)|define|ano (?:ang )?(?:kahulugan|ibig sabihin))\b/iu.test(topic))
    return {
      role: 'system',
      content:
        language +
        ' First translate the term into English. Then give its ordinary dictionary definition in the requested language in a single sentence. Use its most common everyday meaning.',
    };
  if (/^(?:how (?:to|do (?:i|you))|paano (?:mag|gumawa)|show me how)\b/iu.test(topic))
    return {
      role: 'system',
      content:
        (style === 'Taglish'
          ? 'Explain in plain English with some Filipino words mixed in.'
          : language) +
        ' Name the standard technique first. Explain it in three short steps. Describe exactly where to start, what motion to repeat and in what direction, then how to finish. Under 60 words.',
    };
  if (/\b(?:joke|pun|wordplay|punchline|biro)\b/iu.test(topic))
    return {
      role: 'system',
      content:
        language +
        ' Write one original playful line using wordplay about the requested subject. Just the single line. No people or personal claims.',
    };
  const request =
    /[?？]$|^(?:give|tell|suggest|explain|write|how|what|why|paano|ano|anong|can you|please|recommend|make|create|describe)\b/iu.test(
      topic,
    );
  const task = request
    ? 'Answer the last request with one or two concrete, concise sentences. For advice name the recent activity in your first suggestion. Avoid repeating the question or adding another question.'
    : 'Ask one short, kind follow-up question. Only output the question itself. Use new words. No preamble.';
  return {
    role: 'system',
    content:
      language +
      ' You are Recall, an offline conversation companion. ' +
      task +
      ' Respect topic changes and corrections. Never invent personal facts, act for the user or claim to save anything.',
  };
}
function focus(text: string, prior: string | undefined) {
  if (!prior || !advice.test(text)) return '';
  const words = (prior.match(/[\p{L}]{4,}/gu) ?? [])
    .filter(
      (w) =>
        !/^(?:have|just|again|only|also|please|that|been|with|this|today|naman|ulit|lang|aking|akong|isang|para|mayroon|hindi|gusto|there|would|should|could|what|mga|about|from|natin|talaga|kanina|still|very)$/iu.test(
          w,
        ),
    )
    .slice(-4);
  if (!words.length) return '';
  if (dialogueStyle(text) === 'Filipino')
    return (
      '\nIugnay ang payo sa sinabi ko kanina. Gamitin ang “' +
      words.join('”, “') +
      '” sa unang pangungusap.'
    );
  return '\n(If relevant, mention this recent topic in the answer — ' + words.join(', ') + '.)';
}
function content(text: string) {
  // Template tokens must stay ordinary text in every supported tokenizer.
  return text
    .replace(/</g, '‹')
    .replace(/>/g, '›')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/gu, ' ');
}

type Input = Turn & {
  question: string;
  dialogue: Extract<Dialogue, { state: 'complete' | 'failed' }>;
};
export type DialoguePlan = { kind: 'generate'; turn: Turn; inputs: Input[]; omitted: boolean };
export type ChatPlan =
  | DialoguePlan
  | { kind: 'lookup'; turn: Turn; source: 'sample' | 'personal' }
  | { kind: 'local'; turn: Turn }
  | ({ kind: 'evidence' } & Evidence);

function generate(turn: Turn, prior: Turn[]): DialoguePlan {
  const inputs: Input[] = [];
  let omitted = false;
  const plan: DialoguePlan = { kind: 'generate', turn, inputs, omitted };
  if (!resetTopic.test(turn.question!)) {
    for (let i = prior.length - 1; i >= 0; i--) {
      const old = prior[i]!;
      if (old.chat !== turn.chat || !usableTurn(old)) continue;
      if (inputs.length === 6) {
        omitted = true;
        break;
      }
      inputs.unshift(old);
      if (transcriptBytes(messages(plan)) > dialogueBudget) {
        inputs.shift();
        omitted = true;
        break;
      }
      if (resetTopic.test(old.question)) break;
    }
  }
  plan.omitted = omitted;
  return plan;
}

function messages({ inputs, turn }: DialoguePlan): ChatMessage[] {
  const result = [systemMessage(turn.question!)];
  // Keep a user's unfinished thought when only the assistant output was
  // rejected. Group consecutive user messages into one native user role.
  const pending: string[] = [];
  for (const t of inputs) {
    pending.push(content(t.question));
    if (t.dialogue.state === 'complete') {
      result.push(
        { role: 'user', content: pending.join('\n\n') },
        { role: 'assistant', content: content(t.dialogue.body) },
      );
      pending.length = 0;
    }
  }
  const latest = cleanTopic(turn.question!);
  const reminder = focus(latest, inputs.at(-1)?.question);
  const style = dialogueStyle(latest);
  pending.push(
    content(latest) +
      (reminder && style === 'Taglish' && !/^(?:paano|how)\b/iu.test(latest)
        ? '\nSumagot sa Taglish, may halong Filipino at English.'
        : '') +
      reminder,
  );
  result.push({ role: 'user', content: pending.join('\n\n') });
  return result;
}

export function makeRequest(plan: DialoguePlan): DialogueRequest {
  const roles = messages(plan);
  const request: DialogueRequest = {
    id: 'chat-' + plan.turn.id,
    task: 'dialogue',
    messages: roles,
    prompt: transcript(roles),
    locale: chatLocale(plan.turn.question!),
    maxTokens: 160,
  };
  bounded(request);
  return request;
}

export function fitsChat(text: string) {
  return (
    transcriptBytes([systemMessage(text), { role: 'user', content: content(text) }]) <=
    dialogueBudget
  );
}

// A durable slot that can be committed before retrieval. Interrupted calls
// remain visibly stopped until the user asks again.
export function pendingSearch(
  turns: Turn[],
  question: string,
  chat: string,
  date = Date.now(),
): Turn {
  const ids = new Set(turns.map((t) => t.id));
  let id = 'd-' + date;
  for (let n = 1; ids.has(id); n++) id = 'd-' + date + '-' + n;
  return { id, chat, date, question, method: 'search', source: null, local: localClock(date) };
}

// Receiving a message is not permission to write anything. Direct Save
// requests belong to the separate, explicitly confirmed review controller.
export function planChat(
  state: Library,
  text: string,
  chat: string,
  access: boolean,
  search: Pick<Retrieval, 'find'>,
  date = Date.now(),
  deferLookup = false,
): ChatPlan {
  const question = text.trim();
  const intent = message(question);
  if (!question || intent.explicit) throw new ModelError('invalid');
  const turn: Turn = {
    ...pendingSearch(state.turns, question, chat, date),
    method: 'dialogue',
    dialogue: { state: 'stopped' },
  };
  const local = (dialogue: Dialogue): ChatPlan => ({ kind: 'local', turn: { ...turn, dialogue } });
  const notice = safetyNotice(question);
  if (notice) return local({ state: 'local', notice });
  const previous = state.turns.findLast((t) => t.chat === chat);
  if (referencing.test(question)) {
    // Attribute the exact statement instead of asking a model to reconstruct
    // a private detail. Never substitute an assistant message or saved note.
    if (
      usableTurn(previous) &&
      !/[?？]$/u.test(previous.question) &&
      (correction.test(previous.question) ||
        /\b(?:i|my|ako|ko|ang|pinili|iyon|gusto)\b/iu.test(previous.question))
    ) {
      return local({ state: 'quote', context: [previous.id] });
    }
    return local({ state: 'local', notice: 'missing' });
  }
  const ambiguous =
    pronoun.test(question) &&
    /\?|\b(?:where|who|whose|when|what|saan|sino|ano|kailan)\b/iu.test(question);
  if (ambiguous && (!access || !previous?.source || previous.related?.length))
    return local({ state: 'local', notice: 'person' });
  const lookup =
    intent.kind === 'recap' ||
    residenceQuery(question) ||
    ambiguous ||
    (intent.kind === 'ask' &&
      !askingForIdeas(question) &&
      (personalQuestion.test(question.toLowerCase()) ||
        personalQuestion.test(question) ||
        /^(?:what|when|where|who|how) (?:is|was|did|does) [A-Z][a-z]+\b/u.test(question)));
  if (lookup) {
    if (!access) return local({ state: 'local', notice: 'privacy' });
    const source = scopeOf(state, chat)?.status === 'sample' ? 'sample' : 'personal';
    if (deferLookup)
      return { kind: 'lookup', turn: pendingSearch(state.turns, question, chat, date), source };
    return { kind: 'evidence', ...ask(state, question, chat, search, date, source) };
  }
  return generate(turn, state.turns);
}

export function retryDialogue(state: Library, id: string, chat: string) {
  const last = state.turns.findLast((t) => t.chat === chat);
  if (
    !last ||
    last.id !== id ||
    last.method !== 'dialogue' ||
    !last.question ||
    safetyNotice(last.question) ||
    !last.dialogue ||
    !['failed', 'stopped', 'expired'].includes(last.dialogue.state)
  )
    return;
  return generate(
    { ...last, dialogue: { state: 'stopped' } },
    state.turns.filter((t) => t !== last),
  );
}

export type ChatResult =
  { body: string; provider: ModelKind } | Extract<Dialogue, { state: 'failed' }>;
export function stillTalking(state: Library, job: DialoguePlan) {
  return (
    state.turns.findLast((t) => t.chat === job.turn.chat) === job.turn &&
    job.inputs.every((t) => state.turns.includes(t))
  );
}
export function completeDialogue(state: Library, job: DialoguePlan, result: ChatResult): Library {
  if (!stillTalking(state, job)) return state;
  const checked = 'body' in result ? checkedChat(result.body, job.inputs.at(-1)) : undefined;
  const dialogue: Dialogue =
    'state' in result
      ? result
      : checked
        ? {
            state: 'complete',
            provider: result.provider,
            ...checked,
            context: job.inputs.map((t) => t.id),
            ...(job.omitted ? { omitted: true } : {}),
          }
        : { state: 'failed', reason: 'unsafe' };
  return { ...state, turns: state.turns.map((t) => (t === job.turn ? { ...t, dialogue } : t)) };
}

export function replyText(turn: Turn, history: Turn[]) {
  const d = turn.dialogue;
  const tl = chatLocale(turn.question ?? '') === 'fil-PH';
  if (d?.state === 'complete') {
    if (!d.reference) return safeChat(d.body);
    const original = history.find((t) => t.id === d.reference && t.chat === turn.chat);
    if (!usableTurn(original) || d.context.at(-1) !== original.id) return;
    const result = checkedChat(d.body, original);
    return result?.reference === original.id ? result.body : undefined;
  }
  if (d?.state === 'quote') {
    const input = history.find((t) => t.id === d.context[0] && t.chat === turn.chat);
    if (usableTurn(input))
      return (
        (tl ? 'Sabi mo sa usapang ito' : 'You wrote in this chat') + ' — “' + input.question + '”'
      );
    return;
  }
  if (d?.state === 'local') {
    if (d.notice === 'support')
      return tl
        ? 'Salamat sa pagsabi. Makipag-ugnayan sa isang taong pinagkakatiwalaan mo ngayon. Kung nasa panganib ka, tawagan agad ang lokal na serbisyong pang-emergency.'
        : 'Thank you for telling me. Reach out to someone you trust now. If you’re in immediate danger, contact local emergency services right away.';
    if (d.notice === 'safety')
      return tl
        ? 'Hindi ako makapagbibigay ng ligtas na sagot sa kahilingang ito. Subukan ang ibang tanong.'
        : 'I can’t answer that request safely. Please try a different question.';
    if (d.notice === 'person' && dialogueStyle(turn.question ?? '') === 'Taglish')
      return 'Which person ang tinutukoy mo?';
    if (d.notice === 'person') return tl ? 'Sino ang tinutukoy mo?' : 'Which person do you mean?';
    if (d.notice === 'privacy')
      return tl
        ? 'Naka-off ang paggamit ng mga tala. Piliin ang Ask o i-on ang Use saved memories.'
        : 'Saved memories are off. Choose Ask or turn on Use saved memories to check.';
    return tl
      ? 'Hindi ko makita ang detalyeng iyon sa usapang ito.'
      : 'I can’t confirm that detail from this conversation.';
  }
}

export function dialogueStatus(turn: Turn) {
  const d = turn.dialogue;
  if (d?.state === 'failed')
    return {
      unsafe: 'I couldn’t verify that reply. Try rephrasing your message.',
      timeout: 'The model took too long. Try a shorter message.',
      truncated: 'The reply reached the model’s limit. Ask for a shorter reply.',
      unavailable: 'The model is unavailable. Check AI setup or use Ask.',
      memory: 'Low memory. Close other apps and retry.',
      length: 'That message is too long for this model.',
    }[d.reason];
  return d?.state === 'stopped'
    ? 'Reply stopped.'
    : 'Earlier context changed. Ask again for a fresh reply.';
}

export async function runDialogue(
  plan: DialoguePlan,
  provider: Provider,
  signal: AbortSignal,
  onProgress: (body: string) => void,
  timeout = 90000,
): Promise<ChatResult | undefined> {
  if (signal.aborted) return;
  // Recheck stale plans at the provider boundary, including prior failed inputs.
  if (safetyNotice(plan.turn.question ?? '') || plan.inputs.some((t) => !usableTurn(t)))
    return { state: 'failed', reason: 'unsafe' };
  let request: DialogueRequest;
  try {
    request = makeRequest(plan);
  } catch {
    return { state: 'failed', reason: 'length' };
  }
  let stop: () => void;
  let ended = false;
  const aborted = new Promise<undefined>((resolve) => {
    stop = () => {
      ended = true;
      resolve(undefined);
      void provider.cancel(request.id).catch(() => {});
    };
    signal.addEventListener('abort', stop, { once: true });
  });
  const timer = setTimeout(stop!, timeout);
  const screen = readableChunks();
  let shown = '';
  try {
    const raw = await Promise.race([
      provider.generate(request, {
        writing() {
          if (!ended && !signal.aborted) onProgress('');
        },
        token(text) {
          if (ended || signal.aborted) return;
          const next = screen(text);
          if (next !== shown) {
            shown = next;
            onProgress(next);
          }
        },
      }),
      aborted,
    ]);
    if (signal.aborted) return;
    if (ended) return { state: 'failed', reason: 'timeout' };
    const body = checkedChat(raw, plan.inputs.at(-1))?.body;
    if (!body || !body.startsWith(shown)) return { state: 'failed', reason: 'unsafe' };
    return { body, provider: provider.kind };
  } catch (error) {
    if (signal.aborted) return;
    return {
      state: 'failed',
      reason:
        error instanceof ModelError && error.code === 'truncated'
          ? 'truncated'
          : error instanceof ModelError && error.code === 'low-memory'
            ? 'memory'
            : 'unavailable',
    };
  } finally {
    ended = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', stop!);
  }
}
