import { preferenceTerms } from './preferences.ts';

// Strip conversational scaffolding, retaining names, alphanumeric IDs and numbers.
const ignored = new Set(
  (
    'a an the i we from by at our how am my your me is do did does have has had and or of for what can could you would where in to when that at are was were who it its ' +
    'tell please about on find search remember recall put left leave save like likes love loves favorite favourite prefer prefers keep kept store stored which with ' +
    'located location things thing something there this show last again now give get got any know did want happens happen ' +
    'ang mga sa ako nasan nag ko ka kami tayo ng ba ano anong nasaan saan san asan kung may na ay yan ninyo natin niya ni nila siya ito yung ung iyong rin po ulit nga kailan sino bakit paano alin bang kaya ' +
    'hanapin paki pakihanap gusto gustong paborito paboritong hilig mahilig ilagay iniwan naiwan nilagay inilagay nakalagay tinago itinago nakatago nandoon doon andun andoon aking akong mo mayroon'
  ).split(' '),
);
const colors = [
  'red pula pulang',
  'yellow dilaw',
  'blue asul',
  'green berde berdeng luntian',
  'black itim',
  'white puti puting',
  'orange kahel',
  'pink rosas',
  'brown kayumanggi',
  'gray grey abo abuhin',
  'purple lila',
  'silver',
  'gold',
  'beige',
  'tan',
  'bronze',
  'navy',
  'teal',
  'maroon',
  'magenta',
  'cyan',
  'turquoise',
  'violet',
  'indigo',
  'coral',
  'cream',
  'ivory',
  'burgundy',
  'lavender',
  'lilac',
  'olive',
  'crimson',
  'emerald',
  'scarlet',
  'peach',
  'mint',
  'khaki',
  'mustard',
  'tangerine',
];
const groups = [
  'go went gone been visit visited visits bumisita dumaan pumunta nagpunta nakapunta traveled travelled stopped',

  'dislike dislikes',
  'buy bought purchase purchased purchasing binili bumili namili',
  'eat ate eaten kumain kinain',
  'cook cooked nagluto niluto',
  'meet met nakipagkita nakilala',
  'shop shopping',
  'play played naglaro',
  'watch watched nanood pinanood',
  'car cars automobile auto vehicle parked parking park kotse sasakyan nakaparada ipinarada pinark nagpark paradahan',
  'key keys susi',
  'wallet pitaka',
  'umbrella payong',
  'bag bags backpack',
  'glasses eyeglasses salamin',
  'luggage maleta suitcase',
  'bike bicycle bisikleta',
  'passport pasaporte',
  'shoe shoes sapatos',
  'book books aklat libro',
  'phone cellphone telepono',
  'medicine medication gamot',
  'dog aso',
  'cat pusa',
  'bread tinapay',
  'shirt damit',
  'laptop computer',
  'house bahay home',
  'kitchen kusina',
  'package parcel pakete delivery deliveries padala',
  'restaurant kainan restawran',
  'door pintuan pinto',
  'front harap harapan',
  'birthday kaarawan',
  'appointment schedule iskedyul',
  'mother mom mama nanay inay',
  'father dad papa tatay itay',
  'spouse asawa',
  'sister',
  'brother kuya',
  'grandmother grandma lola',
  'grandfather grandpa lolo',
  'friend kaibigan',
  'school paaralan',
  'office opisina',
  'flower flowers bulaklak',
  'milk gatas',
  ...colors,
  'water tubig',
  'food pagkain',
  'color colour kulay',
  'charger chargers',
  'name named pangalan',
  'code codes',
  'ticket tickets tiket',
].map((s) => s.split(' '));
const families = new Map(groups.flatMap((words) => words.map((word) => [word, words] as const)));
export const synonyms = (word: string) => families.get(word) ?? [word];
export const canonical = (word: string) => synonyms(word)[0]!;
const shades = new Set(colors.map((row) => row.split(' ')[0]));
export const isShade = (word: string) => shades.has(word);

// "A blue scarf on my desk" and "my keys and a blue scarf" do not say
// whose scarf it is. Stop at the first word outside the noun phrase.
function personalObject(words: string[], i: number, subjects: string[], suffix: string) {
  if (/^(?:ko|namin|(?:is|are|was|were) (?:mine|ours)|belongs? to (?:me|us))\b/u.test(suffix))
    return true;
  let start = i;
  while (start > 0) {
    const modifier = words[start - 1]!;
    if (
      !subjects.includes(modifier) &&
      !isShade(modifier) &&
      !/^(?:color|light|dark|bright|pale|na|mga|new|old|spare|extra)$/u.test(modifier)
    )
      break;
    start--;
  }
  const owner = words.slice(Math.max(0, start - 3), start).join(' ');
  return /(?:^| )(?:my|our|aking|aming|(?:i|we) (?:own|have)(?: an?| the)?)$/u.test(owner);
}

export function mentionsOwnObject(terms: string[], text: string) {
  const words = scan(text).map(canonical);
  return words.some(
    (word, i) =>
      terms.includes(word) && personalObject(words, i, terms, words.slice(i + 1).join(' ')),
  );
}

// Check the first mention. In "my camera bag beside my camera" the
// camera is a landmark. In "my camera in my camera bag" it is the object.
const accessory =
  /^(?:cases?|covers?|holders?|straps?|bag|sleeves?|pouch(?:es)?|box(?:es)?|charger|cables?|adapters?|protectors?|screens?|batter(?:y|ies)|lens(?:es)?|key|(?:key)?rings?|remotes?|stands?)$/u;
function attached(words: string[], i: number) {
  const next = words[i + 1];
  if (next && accessory.test(next)) return next;
  const before = words[i - 1];
  const forIndex = before && /^(?:my|our|the|aking|aming)$/u.test(before) ? i - 2 : i - 1;
  if (/^(?:for|ng)$/u.test(words[forIndex] ?? '')) {
    const head = words[forIndex - 1];
    if (head && accessory.test(head)) return head;
  }
}
export function differentObject(question: string, terms: string[], text: string) {
  const query = scan(question).map(canonical);
  const words = scan(text).map(canonical);
  return terms.some((term) => {
    if (isShade(term)) return false;
    const i = words.indexOf(term);
    const j = query.indexOf(term);
    return i >= 0 && j >= 0 && attached(words, i) !== attached(query, j);
  });
}

// For “what color” the noun and descriptor must be attached. A blue bowl
// containing keys says nothing about the color of those keys. Keep the
// prepositions and sentence boundaries we normally drop during indexing.
export function describesColor(terms: string[], text: string, personal = false) {
  const subjects = terms.filter((t) => t !== 'color' && !isShade(t));
  if (!subjects.length) return false;
  return text.split(/[.!?,;\n]/u).some((phrase) => {
    const words = scan(phrase).map(canonical);
    if (!subjects.every((term) => words.includes(term))) return false;
    return words.some((word, i) => {
      if (!subjects.includes(word)) return false;
      const suffix = words.slice(i + 1).join(' ');
      if (personal && !personalObject(words, i, subjects, suffix)) return false;
      let before = i - 1;
      if (words[before] === 'na') before--;
      if (words[before] === 'mga') before--;
      if (['ang', 'yung'].includes(words[before] ?? '')) before--;
      if (isShade(words[before] ?? '')) return true;
      const after =
        /^(?:(?:ko|namin) )?(?:is|are|was|were|ay) (?:now )?(?:(?:color|light|dark|bright|pale) )?(\p{L}+)/u.exec(
          suffix,
        );
      return !!after?.[1] && isShade(after[1]);
    });
  });
}

function scan(input: string) {
  return (
    input
      .normalize('NFKD')
      .toLowerCase()
      .replace(/\p{M}/gu, '')
      .replace(/['’]s\b/g, '')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}
export function tokens(input: string) {
  const words = scan(
    input
      .replace(/^magkano\b|^how much\b(?=.*\b(?:cost|paid|pay|spend|spent|price|charge)\b)/iu, '')
      .replace(/\breading (?:glasses|eyeglasses)\b/giu, 'glasses')
      .replace(/^(?:nung|noong)\s+(?=kailan\b)/i, '')
      .replace(/\b(where|when|what|how|who)['’]d\b/gi, '$1 did')
      .replace(/\b(i|we)['’]ve\b/gi, '$1 have')
      .replace(/\b(where (?:have|had) (?:i|we)) been\b/gi, '$1 gone')
      .replace(/^(what|which) (day|time|date)\b|^ano(?:ng| ang) (oras|araw|petsa)\b/i, ''),
  );
  return [...new Set(words.filter((t) => !ignored.has(t)))];
}
// A clue about the front of a home can refer to an unqualified front
// entrance. Keep "front" and every object, color and ID. Do not generalize
// "house" to an arbitrary door, or join clues across sentences.
export function matchingTerms(question: string, text: string, terms: string[]) {
  terms = preferenceTerms(question, text, terms);
  if (
    !terms.includes('bahay') ||
    !/\bsa (?:may )?harap(?:an)? ng bahay\b/iu.test(question) ||
    !/^[^.!?;\n]*\b(?:by|beside|near|at|next to|in front of) (?:the |my |our )?front (?:door|entrance)[.!]?$/iu.test(
      text.trim(),
    ) ||
    /\b(?:work|office|shop|store|hotel|school|restaurant|their|his|her|your|ni|kay)\b|\p{L}['’]s\b/iu.test(
      text,
    )
  )
    return terms;
  return terms.filter((t) => t !== 'bahay');
}

export function matchQuery(words: string[]) {
  // Only tokens from the scanner enter the FTS expression, quoted as literals.
  const first = words.slice(0, 24);
  const terms = first.flatMap(synonyms);
  // Offer additional activities as candidates only in the direction of a
  // generic visit query. A walk or stay is never evidence of driving.
  if (first.some((w) => canonical(w) === 'go'))
    terms.push('drove', 'walked', 'flew', 'rode', 'stayed');
  return [...new Set(terms)].map((t) => '"' + t.replaceAll('"', '""') + '"').join(' OR ');
}
