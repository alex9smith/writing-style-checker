/** The endings a verb can have, apart from its base form. */
export type VerbForm = "s" | "ed" | "ing";

export const VERB_FORMS: VerbForm[] = ["s", "ed", "ing"];

/**
 * Forms that don't follow the usual spelling rules. When the past tense and
 * past participle are different, "ed" has both, since either could fit.
 */
const IRREGULAR_VERBS: Record<string, Partial<Record<VerbForm, string[]>>> = {
  begin: { ed: ["began", "begun"], ing: ["beginning"] },
  bind: { ed: ["bound"] },
  buy: { ed: ["bought"] },
  choose: { ed: ["chose", "chosen"] },
  compel: { ed: ["compelled"], ing: ["compelling"] },
  cut: { ed: ["cut"], ing: ["cutting"] },
  die: { ing: ["dying"] },
  do: { s: ["does"], ed: ["did", "done"] },
  drop: { ed: ["dropped"], ing: ["dropping"] },
  find: { ed: ["found"] },
  get: { ed: ["got"], ing: ["getting"] },
  give: { ed: ["gave", "given"] },
  go: { s: ["goes"], ed: ["went", "gone"] },
  have: { s: ["has"], ed: ["had"] },
  keep: { ed: ["kept"] },
  leave: { ed: ["left"] },
  let: { ed: ["let"], ing: ["letting"] },
  lose: { ed: ["lost"] },
  meet: { ed: ["met"] },
  plan: { ed: ["planned"], ing: ["planning"] },
  put: { ed: ["put"], ing: ["putting"] },
  refer: { ed: ["referred"], ing: ["referring"] },
  say: { ed: ["said"] },
  send: { ed: ["sent"] },
  show: { ed: ["showed", "shown"] },
  span: { ed: ["spanned"], ing: ["spanning"] },
  speed: { ed: ["sped"] },
  spend: { ed: ["spent"] },
  stop: { ed: ["stopped"], ing: ["stopping"] },
  take: { ed: ["took", "taken"] },
  tell: { ed: ["told"] },
  transmit: { ed: ["transmitted"], ing: ["transmitting"] },
};

function addRegularEnding(word: string, form: VerbForm): string {
  const endsInConsonantAndY = /[^aeiou]y$/.test(word);
  switch (form) {
    case "s":
      if (endsInConsonantAndY) {
        return word.slice(0, -1) + "ies";
      }
      return word + (/(?:s|x|z|ch|sh)$/.test(word) ? "es" : "s");
    case "ed":
      if (endsInConsonantAndY) {
        return word.slice(0, -1) + "ied";
      }
      return word + (word.endsWith("e") ? "d" : "ed");
    case "ing":
      // Drop a silent "e", but keep both in words like "agree".
      return (/[^e]e$/.test(word) ? word.slice(0, -1) : word) + "ing";
  }
}

/**
 * Puts a verb into another form, e.g. "carry" to "carried". In a phrase like
 * "carry out" the verb is the first word, so the rest stays the same.
 */
export function inflectVerb(phrase: string, form: VerbForm): string[] {
  const [verb, ...rest] = phrase.split(" ");
  const inflected = IRREGULAR_VERBS[verb]?.[form] ?? [
    addRegularEnding(verb, form),
  ];
  return inflected.map((word) => [word, ...rest].join(" "));
}

/** Makes a noun, or the last word of a phrase, plural. */
export function pluralize(noun: string): string {
  return addRegularEnding(noun, "s");
}
