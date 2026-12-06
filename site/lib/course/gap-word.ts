/**
 * For "insert the missing fragment" prompts such as «bun___» or «Rom___nia»,
 * the stored answer is only the fragment (ă, â). Showing and voicing the whole
 * word (bună, România) teaches more than a lone letter.
 *
 * Returns the completed word, or undefined when the gap is a whole word
 * (nothing to add), when there is more than one gap, or when the answer
 * is not a short word fragment.
 */
const GAP_TOKEN = /[\p{Script=Latin}'’-]*_{2,}[\p{Script=Latin}'’-]*/gu;
const FRAGMENT = /^[\p{Script=Latin}'’-]{1,12}$/u;

export function gapWord(prompt: string, answer: string): string | undefined {
  const fragment = answer.normalize('NFC').trim();
  if (!FRAGMENT.test(fragment)) return undefined;
  const tokens = prompt.normalize('NFC').match(GAP_TOKEN) ?? [];
  if (tokens.length !== 1) return undefined;
  const [token] = tokens;
  if (/^_+$/.test(token)) return undefined;
  return token.replace(/_{2,}/, fragment);
}
