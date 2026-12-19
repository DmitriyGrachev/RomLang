// Read-only stats over the deep course JSON: prompt templates, lengths,
// repetition of answers and Romanian sentences, "LLM-isms" in Russian text.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
const levels = (process.argv[3] ?? 'A0').split(',');

const words = text => String(text ?? '').split(/\s+/).filter(Boolean).length;
const latinShare = text => {
  const letters = String(text ?? '').match(/\p{L}/gu) ?? [];
  if (!letters.length) return 0;
  return letters.filter(ch => /\p{Script=Latin}/u.test(ch)).length / letters.length;
};

const templates = [
  ['вставить фрагмент/букву', /Вставьте только|пропущенн(ый|ую) (фрагмент|букв)|Допишите|только букв/i],
  ['разделить слитную запись', /слил|слитн|пробел|Разделите|исчезли пробелы|Восстановите пробелы/i],
  ['выбрать слово/часть речи', /Выберите (слово|глагол|имя|местоимение|слово отрицания)|Какое слово называет|Найдите слово/i],
  ['исправить запись', /Исправьте|ошибк|не на своём месте|Восстановите/i],
  ['объяснить по-русски', /Объясните|своими словами/i],
  ['перевести/сказать по-румынски', /Переведите|Скажите по-румынски|Как сказать|Напишите по-румынски/i],
  ['ударение/слог', /ударени|слог/i],
  ['звук/произношение', /звук|произн|слышит/i],
  ['цифра/номер ответа', /одной цифрой|Карточка №|номер/i],
];

const llmisms = [
  'В этой главе', 'Пока ', 'пока ', 'Важно', 'Обратите внимание', 'Это не правило', 'не требуется',
  'достаточно', 'Сначала', 'Затем', 'например', 'то есть', 'помогает', 'Проверьте', 'сохран',
];

for (const level of levels) {
  const chapters = JSON.parse(readFileSync(join(root, `${level}.json`), 'utf8'));
  const all = chapters.flatMap(chapter => chapter.exercises.map(exercise => ({ chapter: chapter.id, ...exercise })));
  const templateCounts = Object.fromEntries(templates.map(([name]) => [name, 0]));
  let unmatched = 0;
  for (const exercise of all) {
    const hit = templates.find(([, pattern]) => pattern.test(exercise.prompt));
    if (hit) templateCounts[hit[0]] += 1; else unmatched += 1;
  }
  const promptWords = all.map(exercise => words(exercise.prompt));
  const explanationWords = all.map(exercise => words(exercise.explanation));
  const avg = list => (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1);
  const answerShort = all.filter(exercise => exercise.answers?.[0] && words(exercise.answers[0]) <= 1).length;
  const answerCounts = new Map();
  for (const exercise of all) {
    const key = String(exercise.answers?.[0] ?? '').toLowerCase().replace(/[.!?]/g, '').trim();
    if (!key) continue;
    answerCounts.set(key, (answerCounts.get(key) ?? 0) + 1);
  }
  const topAnswers = [...answerCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  // Romanian sentences repeated across prompts (quoted Latin fragments of 2+ words).
  const sentenceCounts = new Map();
  for (const exercise of all) {
    const found = String(exercise.prompt).match(/[«"]([^»"]*\p{Script=Latin}[^»"]*)[»"]/gu) ?? [];
    for (const raw of found) {
      const text = raw.slice(1, -1).trim();
      if (words(text) < 2 || latinShare(text) < 0.8) continue;
      sentenceCounts.set(text, (sentenceCounts.get(text) ?? 0) + 1);
    }
  }
  const topSentences = [...sentenceCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  const theoryText = chapters.flatMap(chapter => chapter.sections.flatMap(section => section.body)).join('\n');
  const explanationText = all.map(exercise => `${exercise.explanation ?? ''} ${exercise.hint ?? ''}`).join('\n');
  const countIn = (text, needle) => text.split(needle).length - 1;
  const audio = all.filter(exercise => exercise.audio || exercise.tokens).length;
  console.log(`\n===== ${level}: ${chapters.length} chapters, ${all.length} exercises`);
  console.log('prompt words avg', avg(promptWords), '| max', Math.max(...promptWords),
    '| explanation words avg', avg(explanationWords), '| answers of <=1 word', answerShort,
    `(${Math.round(answerShort / all.length * 100)}%)`, '| with audio/tokens field', audio);
  console.log('latin share in prompts avg', avg(all.map(exercise => latinShare(exercise.prompt) * 100)), '%');
  console.log('templates', JSON.stringify(templateCounts), 'unmatched', unmatched);
  console.log('top answers', JSON.stringify(topAnswers));
  console.log('top repeated RO sentences in prompts', JSON.stringify(topSentences));
  console.log('theory words', words(theoryText), '| llm-isms in theory', JSON.stringify(Object.fromEntries(llmisms.map(item => [item, countIn(theoryText, item)]).filter(([, n]) => n))));
  console.log('llm-isms in hints+explanations', JSON.stringify(Object.fromEntries(llmisms.map(item => [item, countIn(explanationText, item)]).filter(([, n]) => n))));
}
