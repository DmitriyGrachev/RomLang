import {courseSpeech, lessonExampleSpeech} from './audio-manifest.ts';
import {exercisePresentation} from './exercise-presentation.ts';
import {gapWord} from './gap-word.ts';
import {hasDialogue} from './dialogue-ids.ts';
import {gradeDeepAnswer, normalizeForAnswerKey} from './deep-grading.ts';
import type {Presentation} from './lesson-steps.ts';
import {nextStudyReview, retentionAccess} from './deep-progress.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';
import {omitsRomanianMarks} from './engine.ts';
import {chapterCheckTarget} from './next-action.ts';

export function lessonDestination(chapter: DeepChapter, history: readonly StudyEvidence[], now: number, nextId?: string) {
  const target = chapterCheckTarget(chapter.id, history, now, chapter);
  const mode = target.id.endsWith('~retention') ? 'retention' : 'control';
  if (chapter.exercises.some(item => item.mode === mode && retentionAccess(chapter, item, history, now).available)) {
    return {...target, label: 'Проверить себя'};
  }
  const due = nextStudyReview(chapter.id, history, chapter, now);
  const date = due && Date.parse(due) > now ? new Date(due).toLocaleString('ru-RU', {
    timeZone: 'Europe/Bucharest', dateStyle: 'long', timeStyle: 'short',
  }) : undefined;
  return nextId ? {page: 'learn', id: nextId, label: 'Следующий урок', date} : {date};
}

const sentenceBreaks = new Intl.Segmenter('ru', {granularity: 'sentence'});

export function lessonReason(item: DeepExercise, answer: string, canonical: string, status: StudyEvidence['status']) {
  if (status === 'pending') return 'Сравни своё объяснение с разбором по смыслу.';
  const entered = normalizeForAnswerKey(answer, item);
  const expected = normalizeForAnswerKey(canonical, item);
  if (entered !== expected && omitsRomanianMarks(entered, expected)) {
    return 'В ответе пропущена диакритика. Запомни написание с румынскими буквами.';
  }
  if (item.id === 'G.A0.03.practice.01') return 'В слове da после d слышно открытое a.';
  return mainPoint(item);
}

/** Two Russian words outside the quotes, all of them closed: enough to say something about the example. */
function isStatement(text: string) {
  if (text.split('«').length !== text.split('»').length) return false;
  return (text.replace(/«[^»]*»/gu, ' ').match(/[а-яё]{3,}/giu)?.length ?? 0) >= 2;
}

/** The first statement in Russian. The rest of a long explanation opens on request. */
export function mainPoint(item: Pick<DeepExercise, 'id' | 'explanation'>) {
  if (item.id.startsWith('G.A1.')) return item.explanation;
  const sentences = [...sentenceBreaks.segment(item.explanation)];
  const russian = (text: string) => /\p{Script=Cyrillic}/u.test(text);
  // An explanation can open with a Romanian example. The reason in Russian must not stay hidden behind it.
  if (sentences.length && !russian(sentences[0].segment) && item.explanation.length <= 200) return item.explanation;
  const statement = sentences.find(({segment}) => russian(segment) && !/\?\s*$/u.test(segment)) ?? sentences[0];
  // A full stop inside a Romanian example or its translation does not end the statement.
  const end = statement && sentences.slice(sentences.indexOf(statement))
    .map(({index, segment}) => index + segment.length)
    .find(length => isStatement(item.explanation.slice(0, length)));
  const first = end && item.explanation.slice(0, end).trim();
  return first && first.split(/\s+/u).length >= 4 ? first : item.explanation;
}

export function lessonDetail(item: DeepExercise, reason: string) {
  const full = item.explanation.trim();
  const rest = full.startsWith(reason) ? full.slice(reason.length).trim() : full;
  return rest || (item.hint && item.hint !== reason ? 'Как проверить себя · ' + item.hint : '');
}

// A key can accept several phrasings. Demonstrate the one the student can
// actually select or assemble, without rewriting the graded receipt.
export function shownLessonAnswer(item: DeepExercise, view?: Presentation, stored?: string) {
  if (view?.as === 'tiles') return view.tokens.join(' ');
  const options = view?.options;
  if (stored && options?.some(option => normalizeForAnswerKey(option, item) === normalizeForAnswerKey(stored, item))) return stored;
  return options?.find(option => gradeDeepAnswer(option, item).status === 'correct') ?? stored ?? item.answers[0];
}

function gapFrame(item: DeepExercise) {
  const task = exercisePresentation(item).task;
  if (task.includes('__')) return task;
  const prompt = item.prompt.split(/\s+Перевод\s*:/u)[0];
  if (prompt.match(/_{2,}/gu)?.length !== 1) return '';
  const quoted = /«([^«»\n]*_{2,}[^«»\n]*)»/u.exec(prompt)?.[1];
  if (quoted) return /[.?!]$/u.test(quoted) ? quoted : quoted + '.';
  return prompt.split(/(?:[.!?:]\s+|\n)/u).find(part => part.includes('__')) ?? '';
}

export function lessonSpeech(item: DeepExercise, canonical: string, say?: string) {
  if (!canonical || /\p{Script=Cyrillic}/u.test(canonical)) return item.audio && courseSpeech(item.audio);
  if (say && canonical === item.answers[0]) return courseSpeech(say) ?? lessonExampleSpeech(canonical);
  const word = gapWord(item.prompt, canonical);
  const task = item.kind === 'gap' ? gapFrame(item) : '';
  if (item.kind === 'gap' && task.match(/_{2,}/gu)?.length === 1
      && (word || !/\p{L}__|__\p{L}/u.test(task))) {
    const phrase = courseSpeech(task.replace(/_{2,}/u, () => canonical));
    if (phrase) return phrase;
  }
  return lessonExampleSpeech(word ?? canonical);
}

export function lessonNext(chapter: DeepChapter, nextId?: string) {
  if (hasDialogue(chapter.id)) {
    return {page: 'talk', id: chapter.id, label: 'Разговор · 2 мин'};
  }
  return nextId ? {page: 'learn', id: nextId, label: 'Следующий урок'}
    : {page: 'check', id: chapter.id, label: 'Проверить себя'};
}

export function lessonHighlights(chapter: DeepChapter) {
  const spoken = new Set<string>();
  const examples = chapter.examples.filter(({ro}) => {
    const speech = lessonExampleSpeech(ro);
    if (!speech || spoken.has(speech)) return false;
    spoken.add(speech);
    return true;
  });
  // In a conversation prefer lines the learner actually says.
  if (chapter.profile === 'phrase') {
    const practice = chapter.exercises.filter(item => item.mode === 'practice');
    const preferred = ['T3', 'T6', 'T7'].flatMap(template => {
      const match = practice.find(item => item.template === template
        && examples.some(example => example.ro === item.answers[0]));
      return match ? [match.answers[0]] : [];
    });
    const order = [...preferred, ...practice.flatMap(item => item.answers)];
    const rank = (ro: string) => order.includes(ro) ? order.indexOf(ro) : order.length;
    examples.sort((a, b) => rank(a.ro) - rank(b.ro));
  }
  return examples.slice(0, 3);
}

const outcomes: Record<string, string> = {
  'G.A0.09': 'поздороваешься и поблагодаришь',
  'G.A0.10': 'попросишь повторить',
  'G.A0.11': 'ответишь на кассе',
  'G.A0.12': 'спросишь цену и поймёшь сумму',
  'G.A0.13': 'ответишь курьеру у домофона',
  'G.A0.14': 'представишься соседу',
  'G.A0.15': 'уточнишь, где остановка',
  'G.A0.16': 'закажешь напиток',
  'G.A0.17': 'договоришься о встрече',
  'G.A0.18': 'объяснишь, что болит',
  'G.A0.19': 'напишешь администратору дома',
  'G.A0.20': 'попросишь прислать сообщение',
};

export function lessonOutcome(chapter: DeepChapter) {
  return 'Теперь ты ' + (outcomes[chapter.id] ?? 'можешь сказать это по-румынски');
}
