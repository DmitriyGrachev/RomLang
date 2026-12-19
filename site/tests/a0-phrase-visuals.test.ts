import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap} from '../lib/course/deep.ts';
import {normalizeDeep} from '../lib/course/deep-grading.ts';
import {visualsForChapter} from '../lib/course/theory-visuals.ts';

for (let number = 9; number <= 20; number++) {
  const id = 'G.A0.' + String(number).padStart(2, '0');

  test(`${id} — примеры схемы взяты из теории этой главы и не дублируют ключи`, () => {
    const chapter = deepChapterMap.get(id);
    assert.ok(chapter);
    const [visual] = visualsForChapter(id);
    assert.ok(visual);
    assert.ok(visual.sourceIds.every(source => chapter.sourceIds.includes(source)));
    assert.doesNotMatch(JSON.stringify(visual), /[şŞţŢ]/);

    const theory = [
      ...chapter.sections.flatMap(section => section.body),
      ...chapter.forms.flatMap(form => [...form.rows.flat(), form.note]),
      ...chapter.examples.map(example => example.ro),
    ];
    const excerpts = theory.map(normalizeDeep);
    const questions = [
      ...chapter.exercises,
      ...chapter.listening.questions,
      ...chapter.listening.transferQuestions,
    ];
    const answers = new Set(questions.flatMap(question => question.answers).map(normalizeDeep));
    const fields = [visual.title, visual.intro, visual.takeaway, visual.caution];
    for (const frame of visual.frames) {
      fields.push(frame.label, frame.caption, frame.explanation, ...frame.links.map(link => link.label));
      const examples = frame.nodes.filter(node => node.lang === 'ro');
      assert.ok(examples.length > 0, frame.id);
      for (const example of examples) {
        assert.ok(theory.some(text => text.includes(example.text)), example.text);
      }
      for (const node of frame.nodes) fields.push(node.label, node.text, node.note);
    }
    for (const field of fields) {
      assert.ok(!answers.has(normalizeDeep(field)), `Совпадение с ответом в ${id} — ${field}`);
      // Румынские слова встречаются и внутри русских пояснений.
      for (const phrase of field.match(/\p{Script=Latin}+(?:[ ,]+\p{Script=Latin}+)*/gu) ?? []) {
        const text = normalizeDeep(phrase);
        assert.ok(excerpts.some(excerpt => excerpt.includes(text)), `Нет в теории ${id} — ${phrase}`);
        assert.ok(!answers.has(text), `Ключ в пояснении ${id} — ${phrase}`);
      }
    }
  });
}
