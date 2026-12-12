import { gradeDeepAnswer } from '../../../lib/course/deep-grading.ts';

// Форматы банка 68a84ed. Берём текст до правки только из условия.
function originalText(level, { prompt, context }) {
  const lines = prompt.split('\n');
  const last = lines.at(-1);

  if (level === 'B2') {
    // В условии бывает ещё одна цитата перед строкой с выделением.
    // В задаче с процентами ошибочная оценка дана перед строкой с пропуском.
    const estimate = prompt.match(/Исправьте оценку роста «(\d+%)»/u);
    if (estimate) return estimate[1];
    const marks = [...last.matchAll(/«([\p{Script=Latin}\d% -]+)»/gu)];
    return marks.length === 1 ? marks[0][1] : undefined;
  }

  if (level === 'A2' || level === 'B1') {
    // В трёх заданиях B1 на gerunziu просят только начальный оборот.
    if (lines.length === 1 && prompt.includes('în timp ce')) {
      return prompt.match(/«([^,»]+),[^»]+»/u)?.[1];
    }
    // Переписываем всё, включая слова вне выделения. Пропуски и наборы
    // блоков через косую черту не дают готовой исходной фразы.
    const source = lines.length > 1 ? last : context;
    if (!source || /[_/\p{Script=Cyrillic}]/u.test(source)) return;
    return source.replace(/[«»]/g, '');
  }

  if (level === 'A0' || level === 'A1') {
    if (context) return context;
    const drink = prompt.match(/«Beau ([^.]+)\.»/u);
    if (drink) return drink[1];
    const quote = prompt.match(/«([\p{Script=Latin} .?!-]+)»/u);
    if (quote) return quote[1];

    // Первое двоеточие отделяет инструкцию. Второе может входить в ответ.
    const text = prompt.match(/: (.+)$/u)?.[1].replace(/ \([^)]+\)$/u, '');
    // Точка после отдельного слова или именной группы завершает инструкцию.
    return text?.replace(/^((?:un |niște |o )?\p{Ll}+)\.$/u, '$1');
  }
}

export function editProbes(chapters) {
  const probes = [];
  for (const { level, exercises } of chapters) {
    for (const item of exercises) {
      if (item.kind !== 'edit') continue;
      const entered = originalText(level, item);
      if (entered && gradeDeepAnswer(entered, item).status === 'incorrect') {
        probes.push({ id: item.id, entered });
      }
    }
  }
  return probes;
}
