import { normalizeCourseSearch } from '../course-search.ts';
import { verbs } from './verbs.ts';
import { moods } from './moods.ts';
import { pronouns } from './pronouns.ts';
import { nouns } from './nouns.ts';
import { numbers } from './numbers.ts';
import { prepositions } from './prepositions.ts';
import { connectors } from './connectors.ts';
import { spelling } from './spelling.ts';

export const grammarSections = [
  { title: 'Глаголы и спряжения', articles: verbs },
  { title: 'Времена и наклонения', articles: moods },
  { title: 'Личные и другие местоимения', articles: pronouns },
  { title: 'Артикли, падежи и согласование', articles: nouns },
  { title: 'Числительные', articles: numbers },
  { title: 'Предлоги и управление', articles: prepositions },
  { title: 'Союзы и связки', articles: connectors },
  { title: 'Орфография и пунктуация', articles: spelling },
];

const fold = (text: string) => normalizeCourseSearch(text).replace(/[- ]+/g, ' ').trim();

// Keep each form separate so an exact cell match outranks a mention in a long explanation.
const index = grammarSections.flatMap(({ title: section, articles }) => articles.map(article => {
  const cells = article.tables.flatMap(table => [
    table.caption, ...table.columns, ...table.rows.flat(), table.note ?? '',
  ]);
  const fields = [article.title, ...article.keywords, ...cells, article.example.ro, article.example.ru,
    article.summary, section, article.chapterId].filter(Boolean).map(text => ({ text, key: fold(text) }));
  const all = ' ' + fields.map(field => field.key).join(' ') + ' ';
  return { section, article, fields, all };
}));

export function grammarEntry(id: string) {
  return index.find(entry => entry.article.id === id);
}

export function searchGrammar(query: string, section = '') {
  const input = query.slice(0, 200);
  const code = /^(?:G\.)?([AB]\d\.\d+)$/i.exec(input.trim())?.[1];
  if (code) {
    const id = 'G.' + code.toUpperCase();
    return index.filter(entry => entry.article.chapterId === id && (!section || section === entry.section))
      .map(entry => ({ ...entry, score: 1, match: '' }));
  }
  const phrase = fold(input);
  const joined = normalizeCourseSearch(input).includes('-');
  const accented = /[ăâîșț]/iu.test(input) ? input.trim().toLocaleLowerCase('ro') : '';
  const terms = phrase.split(' ');
  return index.flatMap(entry => {
    if (section && section !== entry.section) return [];
    if (!phrase) return [{ ...entry, score: 0, match: '' }];
    // Short forms (îl, la, să) should not match the middle of unrelated words.
    if (!terms.every(term => entry.all.includes(term.length < 3 ? ' ' + term + ' ' : term))) return [];
    let score = 0;
    let match = '';
    for (const { key, text } of entry.fields) {
      const whole = (' ' + key + ' ').includes(' ' + phrase + ' ');
      if (joined && !whole) continue;
      const base = key === phrase ? 6 : whole ? 4 : phrase.length >= 3 && key.includes(phrase) ? 2 : 0;
      if (!base) continue;
      const weight = base + (text === entry.article.title ? 3 : 0)
        + (accented && text.toLocaleLowerCase('ro').includes(accented) ? 4 : 0);
      if (weight > score) {
        score = weight;
        match = text;
      }
    }
    if (joined && !match) return [];
    return [{ ...entry, score, match }];
  }).sort((a, b) => b.score - a.score);
}
