// A question about a kind of food or drink can be answered by a literal
// preference for one of its members. Restrict the check to the value of
// the preference, never the name, a nearby sentence or a semantic score.
const vegetables =
  /\b(?:vegetables?|gulay|carrots?|cabbage|broccoli|spinach|tomato(?:es)?|potato(?:es)?|onions?|corn|lettuce|peppers?|pumpkin|squash|eggplant|beans|peas|cucumber|ampalaya|talong|kalabasa|pipino|patatas|pechay|kangkong|kamote|repolyo|sitaw|okra|malunggay|kamatis|labanos|sibuyas|mais)\s*$/iu;
const fruit =
  /\b(?:fruits?|prutas|apples?|oranges?|pears?|grapes?|pineapples?|berries|strawberr(?:y|ies)|peach(?:es)?|kiwi|mango(?:es|s)?|bananas?|watermelon|papaya|cherries|lemons?|plums?|coconuts?|ubas|mangga|saging|pinya|pakwan|mansanas|suha|lanzones|rambutan|dalandan|bayabas|calamansi)\s*$/iu;
const food =
  /\b(?:food|pagkain|meal|soup|stew|salad|noodles?|rice|bread|cake|pastries|pastry|curry|sandwich(?:es)?|eggs?|omelet|toast|pancakes?|yogurt|cookies?|brownies|pasta|pizza|pudding|chocolate|ice cream|pie|candy|crackers?|chips|fish|chicken|beef|pork|steak|tofu|shrimp|cheese|peanuts?|almonds?|sushi|ramen|sinigang|adobo|sisig|tapa|pancit|pansit|tinola|kare-kare|sopas|kanin|lugaw|tinapay|pandesal|itlog|bagoong|isda|hipon|manok|baboy|lechon|inihaw|kakanin|bibingka|palitaw|puto|turon|suman|kutsinta|halo-halo)\s*$/iu;
const drink =
  /\b(?:drinks?|beverages?|water|coffee|tea|juice|soda|lemonade|milk|latte|mocha|espresso|cappuccino|smoothies?|milkshakes?|beer|wine|cider|inumin|tubig|kape|gatas|tsaa|salabat|serbesa)\s*$/iu;
const likes =
  /\b(?:like|likes|loves?|prefers?|gusto(?:ng)?|paborito(?:ng)?|favou?rite|mahilig)\b/iu;

export function preferenceTerms(question: string, text: string, terms: string[]) {
  if (!likes.test(question)) return terms;
  const value =
    /^(?:[\p{L}'’-]+ (?:likes|loves|prefers|like|love|prefer)|(?:gusto|paborito) (?:ni [\p{L}'’-]+|ko) ang|mahilig si [\p{L}'’-]+ sa) ([^.!?;\n]+)/iu.exec(
      text,
    )?.[1];
  if (
    !value ||
    /\b(?:and|but|with|on|about|for|to|[a-z]+ing\s+|pictures?|photos?|shop|books?|music|flavou?red|scented|at|pero|kasama)\b/iu.test(
      value,
    )
  )
    return terms;
  const beverage = drink.test(value);
  const edible = vegetables.test(value) || fruit.test(value) || food.test(value);
  if (!beverage && !edible) return terms;
  // Keep an explicit item, name or category qualifier in the query. For
  // example, knowing a favorite dessert doesn't establish a favorite fruit.
  const requested =
    /\b(?:food|foods|pagkain|to eat|drinks?|beverages?|inumin|to drink|vegetables?|gulay|fruits?|prutas)\b/iu
      .exec(question)?.[0]
      .toLowerCase();
  if (!requested) return terms;
  const category = requested.replace(/^to /u, '');
  const includes = /^(?:drink|drinks|beverage|beverages|inumin)$/u.test(category)
    ? beverage && !food.test(value)
    : !beverage &&
      (/^(?:vegetables?|gulay)$/u.test(category)
        ? vegetables.test(value)
        : /^(?:fruits?|prutas)$/u.test(category)
          ? fruit.test(value)
          : edible);
  return includes ? terms.filter((t) => t !== category) : terms;
}
