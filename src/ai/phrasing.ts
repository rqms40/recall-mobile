import { usesFilipino, socialReply } from '../domain/intent.ts';
import { type Turn } from '../domain/memory.ts';
import type { Claim, Response } from './answers.ts';

// Only public stand-ins cross the inference boundary. One pass reinstates
// complete private phrases after the entire response passes a semantic check.
// Never perform successive substitutions on the user's original text.
export type Frame = {
  prompt: string;
  locale: 'en' | 'fil-PH';
  render: (text: string) => string | undefined;
};
type Fields = Record<string, string>;
export const replyInstructions =
  'You are Recall, a private memory assistant. Use the second person when referring to the user. Give just one brief conversational reply. Do not add information or take actions.';
const plain = (s: string) => s.normalize('NFC').replace(/[’]/gu, "'").trim();
function realize(raw: string, fields: Fields) {
  const keys = Object.keys(fields).sort((a, b) => b.length - a.length);
  const pattern = new RegExp('\\b(?:' + keys.join('|') + ')\\b', 'giu');
  const seen = new Set<string>();
  const text = raw.replace(pattern, (label) => {
    const key = label.toLowerCase();
    seen.add(key);
    return fields[key] ?? label;
  });
  if (seen.size !== keys.length || keys.some((key) => !seen.has(key))) return;
  return text;
}

const examples = {
  visit:
    'The user went to Roma on Lunes.\nQ: Saan at kailan ako pumunta?\nA: Pumunta ka sa Roma noong Lunes.',
  companion: 'The user was with Mika.\nQ: Sino ang kasama ko?\nA: Kasama mo si Mika.',
  birthday:
    'Mika’s birthday is Mayo 2.\nQ: Kailan ang kaarawan ni Mika?\nA: Mayo 2 ang kaarawan ni Mika.',
  likes: 'Mika likes kanin.\nQ: Ano ang gusto ni Mika?\nA: Gusto ni Mika ang kanin.',
  role: "The user's friend is Mika.\nQ: Sino ang kaibigan ko?\nA: Si Mika ang kaibigan mo.",
  purchase:
    'The user bought mansanas on Lunes.\nQ: Ano ang binili ko?\nA: Bumili ka ng mansanas noong Lunes.',
};
function personal(
  note: string,
  ask: string,
  form: RegExp,
  fields: Fields,
  example?: keyof typeof examples | 'plural',
): Frame {
  const tl = example && example !== 'plural' ? examples[example] : undefined;
  const prompt = tl
    ? 'Answer the question in one short sentence in conversational Filipino (Tagalog), as the memory assistant. Keep all names unchanged. Do not use English.\nFact: ' +
      tl +
      '\nFact: ' +
      note +
      '\nQ: ' +
      ask +
      '\nA:'
    : example === 'plural'
      ? 'As a personal assistant, answer using the single given fact. Answer in one short second person sentence, such as "Your books are on the table."\nFact: ' +
        note +
        '\nQuestion: ' +
        ask +
        '\nAnswer:'
      : replyInstructions +
        '\nAnswer in English. Use you or your for the user. Include the date when known.\nKnown fact: ' +
        note +
        '\nUser: ' +
        ask;
  return {
    prompt,
    locale: tl ? 'fil-PH' : 'en',
    render(raw) {
      const text = plain(raw);
      if (!text || text.length > 180 || /[?!\r\n]/u.test(text)) return;
      const body = text
        .replace(/\.$/u, '')
        .replace(
          tl
            ? /^(?:ayon sa (?:iyong tala|tala mo)|base sa tala mo), /iu
            : /^(?:according to your (?:note|notes)|from your (?:note|notes)|from what you told me), /iu,
          '',
        );
      if (!form.test(body)) return;
      const restored = realize(text, fields);
      if (!restored) return;
      return restored.replace(/\.$/u, '').replace(/^(\p{Ll})/u, (l) => l.toUpperCase()) + '.';
    },
  };
}

function visit(text: string, when: boolean, tl: boolean) {
  const match = (
    tl ? /^Pumunta ka sa (.+?) noong (.+)\.$/u : /^You went to (.+?) on (.+)\.$/u
  ).exec(text);
  if (!match?.[1] || !match[2]) return;
  if (tl)
    return personal(
      'The user went to Lima on Biyernes.',
      when ? 'Kailan ako pumunta sa Lima?' : 'Saan at kailan ako pumunta?',
      /^(?:pumunta ka sa Lima noong Biyernes|noong Biyernes,? pumunta ka sa Lima|sa Lima ka pumunta noong Biyernes)$/iu,
      { lima: match[1], biyernes: match[2] },
      'visit',
    );
  return personal(
    'The user visited Lima on Friday.',
    when ? 'When did I visit Lima?' : 'Where did I go and when?',
    /^(?:you (?:visited|went to) Lima on Friday|on Friday,? you (?:visited|went to) Lima|your visit to Lima was on Friday|you (?:said|told me) (?:that )?you (?:visited|went to) Lima on Friday)$/iu,
    { lima: match[1], friday: match[2] },
  );
}

function position(text: string, q: string) {
  const neutral =
    /^The ([\p{L}\p{M} '-]{1,60}) is ((?:in|on|at|beside|by|next to|behind|near|under|outside|inside|across from|between) .+)\.$/u.exec(
      text,
    );
  if (neutral?.[1] && neutral[2])
    return personal(
      'The bag is in the closet.',
      'Where is the bag?',
      /^(?:the bag is in the closet|you (?:said|told me) (?:that )?the bag (?:is|was) in the closet)$/iu,
      { bag: neutral[1], 'in the closet': neutral[2] },
    );
  const owned = /^The ([\p{L}\p{M} '-]{1,60}) is yours\.$/u.exec(text);
  // A color must modify the owned noun, never a nearby container or someone
  // else's item. Bind both fields before allowing their order to change.
  const colored =
    owned?.[1] && /\b(?:colou?r|kulay)\b/iu.test(q)
      ? /^(red|green|blue|yellow|orange|purple|violet|black|white|gray|grey|pink|brown|silver|gold|teal|beige|tan|maroon) ([\p{L}\p{M}'’-]+)$/iu.exec(
          owned[1],
        )
      : undefined;
  if (colored?.[1] && colored[2])
    return personal(
      'The blue bag belongs to the user.',
      'What color is my bag?',
      /^(?:your bag is blue|the blue bag is yours|the blue bag belongs to you|you own the blue bag)$/iu,
      { blue: colored[1], bag: colored[2] },
    );
  if (owned?.[1])
    return personal(
      'The user owns the blue bag.',
      'Which bag do I own?',
      /^(?:the blue bag is yours|the blue bag belongs to you|you own the blue bag)$/iu,
      { 'blue bag': owned[1] },
    );
  const park =
    /^You parked ((?:in|on|at|beside|by|next to|behind|near|under|outside|inside|across from|between) .+)\.$/u.exec(
      text,
    )?.[1];
  if (park)
    return personal(
      'The user parked in Bay A.',
      'Where did I park?',
      /^(?:you parked in Bay A|you (?:said|told me) (?:that )?you parked in Bay A)$/iu,
      { 'in bay a': park },
    );
  const at =
    /^Your ([\p{L}\p{M} '-]{1,60}) (is|are) ((?:in|on|at|beside|by|next to|behind|near|under|outside|inside|across from|between) .+)\.$/u.exec(
      text,
    );
  if (at?.[1] && at[3]) {
    if (at[2] === 'are')
      return personal(
        'The user’s shoes are in the closet.',
        'Where are my shoes?',
        /^(?:your shoes are in the closet|you (?:said|told me) (?:that )?your shoes (?:are|were) in the closet)$/iu,
        { shoes: at[1], 'in the closet': at[3] },
        'plural',
      );
    return personal(
      'The user’s jacket is in the closet.',
      'Where is my jacket?',
      /^(?:your jacket is in the closet|your jacket's in the closet|you (?:said|told me) (?:that )?your jacket (?:is|was) in the closet)$/iu,
      { jacket: at[1], 'in the closet': at[3] },
    );
  }
}

function personalFact(text: string, tl: boolean) {
  const preference = /^(\p{Lu}[\p{L}'’-]+) (likes|loves|prefers|wants) (.+)\.$/u.exec(text);
  if (preference?.[1] && preference[2] && preference[3]) {
    const verb = preference[2];
    if (tl && verb === 'likes')
      return personal(
        'Morgan likes tsaa.',
        'Ano ang gusto ni Morgan?',
        /^(?:gusto ni Morgan ang tsaa|tsaa ang gusto ni Morgan)$/iu,
        { morgan: preference[1], tsaa: preference[3] },
        'likes',
      );
    const ask = { likes: 'like', loves: 'love', prefers: 'prefer', wants: 'want' }[verb];
    return personal(
      'Morgan ' + verb + ' tea.',
      'What does Morgan ' + ask + '?',
      new RegExp(
        '^(?:(?:you (?:said|told me) (?:that )?|your note says (?:that )?)?Morgan ' +
          verb +
          ' tea|tea is what Morgan ' +
          verb +
          ')$',
        'iu',
      ),
      { morgan: preference[1], tea: preference[3] },
    );
  }
  const birthday = /^(\p{Lu}[\p{L}'’-]+)['’]s birthday is (.+)\.$/u.exec(text);
  if (tl && birthday?.[1] && birthday[2])
    return personal(
      'Morgan’s birthday is Hunyo 8.',
      'Kailan ang kaarawan ni Morgan?',
      /^(?:Hunyo 8 ang kaarawan ni Morgan|ang kaarawan ni Morgan ay (?:sa )?Hunyo 8)$/iu,
      { morgan: birthday[1], 'hunyo 8': birthday[2] },
      'birthday',
    );
  if (birthday?.[1] && birthday[2])
    return personal(
      'Morgan’s birthday is June 8.',
      'When is Morgan’s birthday?',
      /^(?:Morgan's birthday is (?:on )?June 8|June 8 is Morgan's birthday)$/iu,
      { morgan: birthday[1], 'june 8': birthday[2] },
    );
  const role = /^Your (\p{L}+) is (\p{Lu}[\p{L}'’-]+)\.$/u.exec(text);
  if (tl && role?.[1] && role[2])
    return personal(
      "The user's friend is Sam.",
      'Sino ang kaibigan ko?',
      /^(?:si Sam ang kaibigan mo|ang kaibigan mo ay si Sam)$/iu,
      { kaibigan: role[1], sam: role[2] },
      'role',
    );
  if (role?.[1] && role[2])
    return personal(
      'The user’s friend is Sam.',
      'Who is my friend?',
      /^(?:Sam is your friend|your friend is Sam|your friend's name is Sam)$/iu,
      { friend: role[1], sam: role[2] },
    );
}

function timedFact(c: Claim, tl: boolean) {
  if (c.kind === 'companion') {
    const companion = /^You were with (.+)\.$/u.exec(c.text)?.[1];
    if (companion)
      return personal(
        'The user was with Luca.',
        'Who was I with?',
        /^(?:you were with Luca|Luca was with you|you told me (?:that )?you were with Luca)$/iu,
        { luca: companion },
      );
    const kasama = /^Kasama mo (.+)\.$/u.exec(c.text)?.[1];
    if (kasama)
      return personal(
        'The user was with Lena.',
        'Sino ang kasama ko?',
        /^(?:kasama mo si Lena|si Lena ang kasama mo)$/iu,
        { 'si lena': kasama },
        'companion',
      );
  }
  const purchase = /^(?:(.+?) · )?You (bought|purchased) (.+)\.$/u.exec(c.text);
  if (purchase?.[3]) {
    if (tl && purchase[1])
      return personal(
        'The user bought isda on Martes.',
        'Ano ang binili ko?',
        /^(?:bumili ka ng isda noong Martes|noong Martes,? bumili ka ng isda|isda ang binili mo noong Martes)$/iu,
        // Restore the noun phrase under a Filipino predicate. Preserve
        // explicit quantities and capitalized titles such as "A New Day".
        { isda: purchase[3].replace(/^an? (?=\p{L})/u, 'isang '), martes: purchase[1] },
        'purchase',
      );
    if (purchase[1])
      return personal(
        'The user bought lemons on Tuesday.',
        'What did I buy and when?',
        /^(?:you (?:bought|purchased) lemons on Tuesday|on Tuesday,? you (?:bought|purchased) lemons)$/iu,
        { lemons: purchase[3], tuesday: purchase[1] },
      );
    return personal(
      'The user bought lemons.',
      'What did I buy?',
      /^you (?:bought|purchased) lemons$/iu,
      { lemons: purchase[3] },
    );
  }
  const saved = /^You saved this on (.+)\.$/u.exec(c.text)?.[1];
  if (c.kind === 'saved' && saved)
    return personal(
      'The user saved this memory on Tuesday.',
      'When did I save that?',
      /^(?:you saved (?:this|it|that)(?: memory| note)? on Tuesday|this (?:memory|note) was saved on Tuesday)$/iu,
      { tuesday: saved },
    );
  const edit = /^You last edited this on (.+)\.$/u.exec(c.text)?.[1];
  if (c.kind === 'edited' && edit)
    return personal(
      'The user last edited this memory on Tuesday.',
      'When did I last edit it?',
      /^(?:you last edited (?:this|it|that)(?: memory| note)? on Tuesday|this (?:memory|note) was last edited on Tuesday|your last edit was on Tuesday)$/iu,
      { tuesday: edit },
    );
  const told = /^You told me on ([^.]+)\.$/u.exec(c.text)?.[1];
  if (c.kind === 'discussed' && told)
    return personal(
      'The user told you about this on Tuesday.',
      'When did I tell you?',
      /^(?:you (?:told me|mentioned (?:it|this)(?: to me)?)(?: about (?:this|it|that))? on Tuesday|on Tuesday,? you told me(?: about (?:this|it|that))?)$/iu,
      { tuesday: told },
    );
}

export function phrasing(turn: Turn, response: Response): Frame | undefined {
  const q = turn.question;
  if (!q) return;
  if (turn.method === 'social' && socialReply(q)) return social(q);
  if (response.status !== 'answer' || response.claims.length !== 1) return;
  const c = response.claims[0]!;
  // A qualification attached by the evidence layer must survive in full.
  if (response.reply && response.reply !== c.text) return;
  if (!c.sources.length || c.text.length > 480 || /[\n\r]/u.test(c.text)) return;
  const tl = c.text.startsWith('Pumunta ka sa ');
  if (c.kind === 'place') return visit(c.text, /\b(?:when|kailan|kelan|date)\b/iu.test(q), tl);
  const filipino = usesFilipino(q);
  return timedFact(c, filipino) ?? position(c.text, q) ?? personalFact(c.text, filipino);
}

// Allow new combinations of greetings, acknowledgements and invitations.
// Even these source-free exchanges may not assert a user fact or a write.
const greeting =
  /^(?:hi|hello|hey|hiya|hi there|hello there|hey there|hey again|kumusta|kamusta|mabuhay|magandang (?:araw|umaga|hapon|gabi))$/iu;
const appreciation =
  /^(?:you(?:'re| are) (?:very |most )?welcome|no (?:problem|worries)|my pleasure|(?:i'm |i am )?(?:always )?(?:glad|happy) (?:i could |to )help|walang anuman|salamat(?: din| po)?|ang saya kong makatulong)$/iu;
const available =
  /^(?:(?:(?:yes|absolutely), )?(?:i'm|i am) (?:doing (?:well|great)|here(?: (?:for you|to (?:help|listen)))?|(?:always )?(?:happy|ready|glad) to (?:help|listen|assist)|listening)|(?:thanks|thank you) for (?:asking|sharing|telling me)|ayos lang ako|mabuti naman|nandito (?:lang )?ako)$/iu;
const invite =
  /^(?:(?:how|what) can i (?:help|assist)(?: you)?(?: with)?(?: today| now)?|what(?:'s| is) on your mind(?: today)?|how (?:are you(?: doing)?|about you)(?: today)?|what would you like (?:to (?:talk about|remember|share|do)|me to remember)(?: today)?|(?:is there )?anything(?: else)? (?:i can (?:help|assist)(?: you)? with|you(?:'d| would) like to (?:talk about|share))|(?:ka|ku)musta ka(?: naman| ngayon)?|ano(?: ang|'ng) (?:maitutulong ko(?: sa iyo)?|nasa isip mo))$/iu;
const parting =
  /^(?:bye(?: bye)?|goodbye|good night|see you(?: later| soon)?|take care(?: of yourself)?|have a (?:great|good|lovely|nice) (?:day|evening|night)|ingat(?: ka)?|paalam)$/iu;
function social(q: string): Frame | undefined {
  const tl = usesFilipino(q);
  const topic = /\b(?:thanks?|thank you|salamat|ty|tysm|thx)\b/iu.test(q)
    ? 'thanks'
    : /\b(?:bye|goodbye|good night|take care|paalam|ingat)\b/iu.test(q)
      ? 'bye'
      : /\b(?:how are|how is|how do you|what['’]?s up|how['’]?s|kamusta|kumusta)\b/iu.test(q)
        ? 'check'
        : /\b(?:h+i+|he+l+o+|hey|good morning|good afternoon|magandang|mabuhay|uy|greetings)\b/iu.test(
              q,
            )
          ? 'hello'
          : undefined;
  if (!topic) return;
  const messages = tl
    ? { thanks: 'Salamat!', bye: 'Paalam!', check: 'Kumusta ka?', hello: 'Magandang araw!' }
    : { thanks: 'Thank you!', bye: 'Goodbye!', check: 'How are you?', hello: 'Hello!' };
  return {
    locale: tl ? 'fil-PH' : 'en',
    prompt:
      tl && topic === 'hello'
        ? 'Answer in conversational Filipino.\nUser: Magandang gabi!\nRecall: Kumusta!\nUser: Magandang araw!\nRecall:'
        : tl && topic === 'thanks'
          ? 'Reply in Filipino.\nUser: Salamat!\nAssistant: Walang anuman!\nUser: Maraming salamat!\nAssistant:'
          : !tl && topic === 'check'
            ? 'Answer in English in one friendly sentence.\nUser: Are you ready to help?'
            : (tl
                ? 'Answer conversationally in Filipino (Tagalog). Use a single, brief sentence.'
                : replyInstructions + ' Respond briefly and warmly. No personal names or advice.') +
              '\nUser: ' +
              messages[topic],
    render(raw) {
      const text = plain(raw);
      if (text.length > 128 || !text || !/[?!.]$/u.test(text)) return;
      const parts = text.split(/(?<=[?!.])\s+/u);
      if (parts.length > 3 || new Set(parts).size !== parts.length) return;
      let right = false;
      for (const sentence of parts) {
        const phrase = sentence.replace(/[?!.]$/u, '');
        if (sentence.endsWith('?')) {
          if (!invite.test(phrase)) return;
          if (topic === 'hello' || topic === 'check') right = true;
        } else if (appreciation.test(phrase)) {
          if (topic !== 'thanks') return;
          right = true;
        } else if (parting.test(phrase)) {
          if (topic !== 'bye') return;
          right = true;
        } else if (greeting.test(phrase)) {
          if (topic === 'hello') right = true;
        } else if (available.test(phrase)) {
          if (topic === 'check') right = true;
        } else return;
      }
      if (
        !right ||
        (tl &&
          !/\b(?:ka|ko|ako|salamat|ingat|paalam|mabuti|kumusta|anuman|magandang|mabuhay)\b/iu.test(
            text,
          ))
      )
        return;
      return text.replaceAll("'", '’');
    },
  };
}
