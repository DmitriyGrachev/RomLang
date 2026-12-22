import type {WordEntry} from './types.ts';

type Word = Pick<WordEntry, 'id' | 'word' | 'ru' | 'pos' | 'forms'>;

/** «выходить; спускаться (с горы)» → the separate translations. */
function meanings(ru: string): string[] {
  return ru.replace(/\([^)]*\)/gu, '').toLowerCase().replaceAll('ё', 'е')
    .split(/[;,/]/u).map(part => part.trim()).filter(Boolean);
}

function count(amount: number, [one, few, many]: readonly [string, string, string]): string {
  const tens = amount % 100;
  const ones = amount % 10;
  return `${amount} ${tens > 10 && tens < 20 || ones === 0 || ones > 4 ? many : ones === 1 ? one : few}`;
}

const lettersOnly = (text: string) => text.toLowerCase().replace(/[^\p{L}]/gu, '');

/** «a se trezi», «o dovadă» → the small word in front and the word itself. */
function split(word: string) {
  const [, mark = '', rest] = /^(a (?:se )?|o |un )?(.*)$/u.exec(word)!;
  return {mark, rest};
}

function withArticle(word: string): string[] {
  const endings = word.endsWith('i') ? ['ul', 'l', 'le', 'a', 'ua', 'i'] : ['ul', 'l', 'le', 'a', 'ua'];
  return [...endings.map(ending => word + ending), word.replace(/[ăe]$/u, 'a')].filter(form => form !== word);
}

/** Cards normally hold a noun without its article, but some were made from a phrase and keep it. */
function article({word, pos, forms}: Word): string | undefined {
  if (!/^(?:сущ|субст)/u.test(pos) || split(word).mark) return;
  const listed = forms.match(/\p{L}+/gu) ?? [];
  if (listed.some(form => form !== word && withArticle(form).includes(word))) return 'с артиклем';
  const definite = withArticle(word);
  return listed.some(form => form === 'un' || form === 'o' || definite.includes(form)) ? 'без артикля' : undefined;
}

/** The hint already shows «a …», «a se …» or «o …», so typing only the word itself is enough. */
export function withShownMark(answer: string, hint: string | undefined): string {
  const mark = /^(a (?:se )?|o |un )\p{L}*…/u.exec(hint ?? '')?.[1];
  if (!mark || !answer || /^(?:a|o|un)\s/iu.test(answer)) return answer;
  return (/^se\s/iu.test(answer) ? 'a ' : mark) + answer;
}

const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** Some translations quote the word itself: «левая сторона; налево в la stânga». The question hides it: «в la …». */
export function recallPrompt({word, ru}: Pick<Word, 'word' | 'ru'>): string {
  const answer = plain(split(word).rest);
  const stem = answer.length > 3 ? answer.slice(0, -1) : answer;
  const quotes = (token: string) => stem === answer ? plain(token) === answer : plain(token).startsWith(stem);
  const latin = /[\p{Script=Latin}\p{M}]+/gu;
  return ru.replace(latin, token => quotes(token) ? '…' : token);
}

/**
 * «Напиши» accepts only the word of the card. The hint tells the form it expects. When another word of the
 * dictionary has the same translation, it also gives the length and enough first letters to tell them apart.
 */
export function recallHints(words: readonly Word[]): Map<string, string> {
  const spellings = new Map<string, Set<string>>();
  for (const {word, ru} of words) {
    for (const meaning of meanings(ru)) {
      const same = spellings.get(meaning) ?? new Set();
      spellings.set(meaning, same.add(word.toLowerCase()));
    }
  }
  const hints = new Map<string, string>();
  for (const entry of words) {
    const {mark, rest} = split(entry.word);
    const own = lettersOnly(rest);
    const rivals = meanings(entry.ru).flatMap(meaning => [...spellings.get(meaning)!])
      .filter(word => word !== entry.word.toLowerCase()).map(word => lettersOnly(split(word).rest));
    let shown = 1;
    while (shown < own.length - 1 && rivals.some(word => word !== own && word.length === own.length
      && word.startsWith(own.slice(0, shown)))) shown++;
    const words = rest.split(/\s+/u).length;
    const start = mark + (rivals.length ? rest.slice(0, shown) : '');
    const shape = [
      start && start + '…',
      rivals.length ? count(own.length, ['буква', 'буквы', 'букв']) : '',
      words > 1 ? count(words, ['слово', 'слова', 'слов']) : '',
    ].filter(Boolean).join(', ');
    const hint = [article(entry), shape].filter(Boolean).join(' · ');
    if (hint) hints.set(entry.id, hint);
  }
  return hints;
}
