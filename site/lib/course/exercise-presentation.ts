import type {DeepChapter, DeepExercise} from './deep-types.ts';

/** Read the capitalized syllable marker even if the screen reader ignores case. */
export function stressMarker(item: Pick<DeepExercise, 'objectiveId' | 'prompt'>) {
  if (item.objectiveId !== 'G.A0.07.o1') return;
  const samples = /^«([^»]+)»/u.exec(item.prompt)?.[1];
  const marked = samples?.split(/,\s*/u).find(word => /\p{Lu}/u.test(word));
  const syllable = marked?.match(/\p{Lu}+/u)?.[0];
  if (!marked || !syllable) return;
  return 'В слове ' + marked.toLocaleLowerCase('ro') + ' выделен слог ' + syllable.toLocaleLowerCase('ro') + '.';
}

type ExerciseText = Pick<DeepExercise, 'kind' | 'prompt' | 'context' | 'template'>;
export type ExercisePresentation = {
  instruction: string;
  /** Authored conditions that must remain visible, including restrictions and requested meaning. */
  conditions: string;
  task: string;
  context: string;
  /** A translation already visible in the authored prompt; optional language help is separate. */
  translation: string;
  input: 'choice' | 'short' | 'long';
  gap?: {before: string; after: string; fragment: boolean};
};

const instructions: Record<DeepExercise['kind'], string> = {
  choice: 'Выбери подходящий ответ',
  gap: 'Впиши пропущенный фрагмент',
  transform: 'Преобразуй пример',
  edit: 'Исправь запись',
  explain: 'Объясни своими словами',
};
/** Template labels describe the learner's action, independent of the grading kind. */
export function phraseInstruction(template: DeepExercise['template']) {
  switch (template) {
    case 'T3': return 'Собери фразу';
    case 'T5': return 'Напиши по-румынски';
    case 'T6': return 'Запиши на слух';
    case 'T7': return 'Ответь собеседнику';
  }
}

const hasCyrillic = (text: string) => /\p{Script=Cyrillic}/u.test(text);
const isRomanianFrame = (text: string) => !!text.trim() && /[A-Za-zĂÂÎȘȚăâîșț]/u.test(text) && !hasCyrillic(text);

/**
 * Separate only explicit authored boundaries. Mixed or unfamiliar prompts keep their full text.
 * No answer key is consulted: the presentation cannot expose a solution or its length.
 */
export function exercisePresentation(item: ExerciseText): ExercisePresentation {
  const source = item.prompt.trim();
  let condition = source;
  let translation = '';
  let task = '';
  let context = item.context?.trim() ?? '';

  // The standard course template places the complete visible translation at the end.
  const translated = condition.match(/^([\s\S]+?)\s+Перевод\s*:\s*([\s\S]+)$/u);
  if (translated && !/(?:^|\s)Перевод\s*:/u.test(translated[1])) {
    condition = translated[1].trim();
    translation = translated[2].trim();
  }

  // A separate Romanian paragraph is an unambiguous task frame, including multi-gap tasks.
  const lines = condition.split('\n');
  const finalLine = lines.at(-1)?.trim() ?? '';
  if (lines.length > 1 && isRomanianFrame(finalLine) && hasCyrillic(lines.slice(0, -1).join('\n'))) {
    task = finalLine;
    condition = lines.slice(0, -1).join('\n').trim();
  } else {
    // Do not split a colon inside a mixed-language example or a quoted Russian requirement.
    const colon = condition.indexOf(':');
    if (colon > 0 && isRomanianFrame(condition.slice(colon + 1)) && hasCyrillic(condition.slice(0, colon))) {
      task = condition.slice(colon + 1).trim();
      condition = condition.slice(0, colon).trim();
    } else {
      // Some authored recognition tasks put the complete Romanian sentence before the question.
      const firstSentence = condition.match(/^([^\n]+?[.!?])\s+([\s\S]+)$/u);
      // LessonFlow renders the task last. In phrase lessons a quotation or price
      // label can continue past the first punctuation mark, before the Russian cue.
      if (firstSentence && isRomanianFrame(firstSentence[1]) &&
          (item.template ? /^\p{Script=Cyrillic}/u.test(firstSentence[2]) : hasCyrillic(firstSentence[2]))) {
        task = firstSentence[1];
        condition = firstSentence[2];
      }
    }
  }

  // A separate context field may itself carry the frame. Never hide mixed-language context.
  if (!task && isRomanianFrame(context)) {
    task = context;
    context = '';
  }

  const shortRequest = /(?:только\s+(?:пропущенное|(?:пропущенн[а-яё]*\s+)?(?:фрагмент|групп[а-яё]*|форм[а-яё]*|слов[а-яё]*|знак|замен[а-яё]*))|(?:выпиши(?:те)?|запиши(?:те)?|напиши(?:те)?)\s+(?:только\s+)?(?:правильное\s+)?(?:слово|форму)|ответ\s*[—–-]\s*только\s+замена)/iu.test(condition);
  const fullRequest = /(?:вс[еёю]\s+(?:правильную\s+)?(?:предложени[а-яё]*|строк[а-яё]*|фраз[а-яё]*)|(?:полн[а-яё]*|цел[а-яё]*)\s+(?:румынск[а-яё]*\s+)?(?:предложени[а-яё]*|сообщени[а-яё]*|фраз[а-яё]*)|абзац|собственн[а-яё]*\s+(?:пример|текст|пар[а-яё]*))/iu.test(condition);
  const input: ExercisePresentation['input'] = item.kind === 'choice' ? 'choice'
    : item.kind === 'explain' || fullRequest ? 'long'
    : item.kind === 'gap' || shortRequest ? 'short' : 'long';

  const simpleInstruction = !!task && condition.length <= 155 && !/\n/u.test(condition)
    && !/[.!?]\s+\p{Lu}/u.test(condition);
  const result: ExercisePresentation = {
    instruction: simpleInstruction ? condition.replace(/[:.]$/u, '') : phraseInstruction(item.template) ?? instructions[item.kind],
    conditions: simpleInstruction ? '' : condition,
    task, context, translation, input,
  };

  const gaps = [...task.matchAll(/_{2,}/gu)];
  if (input === 'short' && item.kind === 'gap' && gaps.length === 1 && task.length <= 180) {
    const match = gaps[0];
    const before = task.slice(0, match.index);
    const after = task.slice((match.index ?? 0) + match[0].length);
    result.gap = {before, after, fragment: /\p{L}$/u.test(before) || /^\p{L}/u.test(after)};
  }
  return result;
}

/** Choose an existing table using the task's vocabulary, never a generated rule or answer. */
export function exerciseRuleTable(chapter: DeepChapter, item: Pick<DeepExercise, 'prompt' | 'context' | 'hint' | 'objectiveId'>) {
  const tokens = (text: string) => text.toLocaleLowerCase('ro').normalize('NFC').match(/\p{L}{3,}/gu) ?? [];
  const query = new Set(tokens([item.prompt, item.context ?? '', item.hint,
    chapter.objectives.find(objective => objective.id === item.objectiveId)?.label ?? ''].join(' ')));
  let selected = chapter.forms[0];
  let best = -1;
  for (const form of chapter.forms) {
    const heading = new Set(tokens(form.title + ' ' + form.headers.join(' ')));
    const cells = new Set(tokens(form.rows.flat().join(' ')));
    const score = [...query].reduce((sum, token) => sum + (heading.has(token) ? 4 : 0) + (cells.has(token) ? 1 : 0), 0);
    if (score > best) {selected = form; best = score;}
  }
  return selected;
}

/** Keep a Romanian speaker or subject label with its sentence, including the gap. */
export function lessonPresentation(item: ExerciseText, ask?: string) {
  if (!ask?.trim()) return exercisePresentation(item);
  const prompt = item.prompt.replace(/\.\s+(?=[\p{Script=Latin} ]+:\s+[\p{Script=Latin}_])/u, '.\n');
  const view = exercisePresentation({...item, prompt});
  if (view.translation && ask.includes(view.translation.replace(/\.$/u, ''))) view.translation = '';
  return view;
}

/** A full authored question replaces the typing prompt. Only a bare action needs the old conditions. */
export function lessonQuestion(item: ExerciseText, ask?: string, view = lessonPresentation(item, ask)) {
  const original = view.task ? view.conditions || view.instruction : item.prompt;
  const instruction = ask?.trim();
  if (!instruction) return original;
  if (!/^(?:Послушай и )?[Вв]ыбери(?: ответ| вариант)?[.!]?$/u.test(instruction)) return instruction;
  return instruction + ' ' + original.replace(/^(?:напиши(?:те)?|запиши(?:те)?|впиши(?:те)?)\s+/iu, 'Нужно указать ');
}
