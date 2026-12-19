// node --experimental-strip-types scripts/validate-topics.mjs [--partial]
import {pathToFileURL} from 'node:url';
import {chapters, countWords, loadDictionary, finish, partial, read, record, romanian, russian} from './validate-lesson-words.mjs';

export const schedule = new Map([
  ['T.FAMILY', 'G.A1.02'], ['T.HOME', 'G.A1.05'], ['T.COLORS', 'G.A1.06'],
  ['T.JOBS', 'G.A1.10'], ['T.CHORES', 'G.A1.11'], ['T.FOOD', 'G.A1.15'],
  ['T.WEATHER', 'G.A1.16'], ['T.CITY', 'G.A1.17'], ['T.HOBBIES', 'G.A1.22'],
  ['T.BODY', 'G.A1.23'], ['T.CLOTHES', 'G.A2.02'], ['T.ANIMALS', 'G.A2.26'],
  ['T.HOLIDAYS', 'G.A2.31'],
]);

export function topicLinks(topics, dialogues) {
  if (!Array.isArray(topics) || !Array.isArray(dialogues)) return ['Темы и разговоры должны быть массивами'];
  const errors = [];
  const seen = new Set();
  for (const topic of topics) {
    const id = topic?.id;
    if (!schedule.has(id) || seen.has(id)) errors.push('Неизвестная или повторная тема: ' + JSON.stringify(id));
    seen.add(id);
    if (topic?.dialogue !== 'D.' + id + '.1' ||
        dialogues.filter(d => d?.chapterId === id && d?.id === topic.dialogue).length !== 1) {
      errors.push(id + ': нужен один связанный разговор');
    }
  }
  for (const d of dialogues) {
    if (!seen.has(d?.chapterId) || d?.id !== 'D.' + d?.chapterId + '.1') {
      errors.push('Разговор без темы: ' + JSON.stringify(d?.id));
    }
  }
  if (!partial) for (const id of schedule.keys()) if (!seen.has(id)) errors.push('Нет темы ' + id);
  return errors;
}

export function validateTopics(topics, dialogues) {
  const errors = topicLinks(topics, dialogues);
  if (!Array.isArray(topics)) return errors;
  const dictionary = loadDictionary();
  const order = [...schedule.keys()];
  let previous = -1;
  for (const topic of topics) {
    if (!schedule.has(topic?.id)) continue;
    const {id, title, words, after, cards} = topic;
    if (!russian(title)) errors.push(id + ': нужно название по-русски');
    if (after !== schedule.get(id) || !chapters.has(after)) errors.push(id + ': поставь после ' + schedule.get(id));
    if (order.indexOf(id) <= previous) errors.push(id + ': нарушен порядок тем');
    previous = order.indexOf(id);
    if (!Array.isArray(words) || !words.length || words.length > 24 || new Set(words).size !== words.length) {
      errors.push(id + ': нужно от 1 до 24 разных ID слов');
      continue;
    }
    if (!record(cards)) {
      errors.push(id + ': нужен объект cards');
      continue;
    }
    for (const key of Object.keys(cards)) if (!words.includes(key)) errors.push(id + ': лишняя карточка ' + key);
    for (const key of words) {
      const label = id + ' ' + JSON.stringify(key);
      if (!dictionary.has(key)) {
        errors.push(label + ': нет в словаре');
        continue;
      }
      const card = cards[key];
      if (!romanian(card?.ro) || !russian(card?.ru)) errors.push(label + ': проверь слово и перевод');
      if (!romanian(card?.example?.ro) || countWords(card.example.ro) > 8 || !russian(card.example.ru)) {
        errors.push(label + ': нужен пример до 8 слов с переводом');
      }
    }
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const topics = read('topics');
  finish('Тем', validateTopics(topics, read('dialogues/topics')), topics?.length ?? 0);
}
