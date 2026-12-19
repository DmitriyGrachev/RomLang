import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup, renderToString} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {deepChapters, deepSources} from '../lib/course/deep.ts';
import {emptySnapshot} from '../lib/course/records.ts';
import {visibleLanguageSupport} from '../lib/course/romanian-glossary.ts';
import {visualsForChapter} from '../lib/course/theory-visuals.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url);
// LessonArticle imports reference-text.tsx. Keep real React hooks for SSR.
register('./fixtures/today-jsx-loader.mjs', import.meta.url);
const {default: LessonFlow, LessonRun} = await import('../app/screens/LessonFlow.tsx');
const {LessonRoute} = await import('../app/screens/lesson-route.tsx');
const {LessonArticle} = await import('../app/screens/lesson-article.tsx');
const {LessonLanguageHelp, LessonPrompt} = await import('../app/screens/lesson-help.tsx');
const chapter = deepChapters.find(chapter => chapter.id === 'G.A0.01')!;

test('LessonFlow renders its loading shell and the loaded run renders the first card', () => {
  const learning: Learning = {
    accountScope: null, snapshot: emptySnapshot(), hasSnapshot: true, status: 'saved', error: '', hasPending: false,
    recoveryWarning: '', conflicts: [], send: () => { throw new Error('Rendering must never send events'); },
    sendPrepared: () => { throw new Error('Rendering must never send events'); },
    whenQueued: async () => true, retry: async () => {}, restore: async () => {},
    receipts: async () => [], lookupReceipts: async () => ({events: [], queuedEventIds: new Set<string>()}),
    exportProgress: async () => ({events: [], conflicts: [], partial: false, partialReason: ''}),
    exportConflicts: () => {},
  };
  const loading = renderToString(createElement(LessonFlow, {chapterId: chapter.id, learning, navigate: () => {}}));
  assert.ok(loading.includes('Загружаем главу…'));
  const pending = renderToString(createElement(LessonRoute, {
    chapterId: chapter.id, learning, navigate: () => {}, onClose: () => {},
    account: createElement('div', null, 'Вход не выполнен', createElement('a', {href: '/signin'}, 'Войти')),
  }));
  assert.match(pending, /<dialog[^>]+aria-label="Глава"/);
  assert.ok(pending.includes('Открываем урок…'));
  assert.ok(pending.includes('Выйти из урока'));
  assert.ok(pending.includes('Вход не выполнен'));
  assert.ok(pending.includes('href="/signin"'));
  const bundle = {chapter, sources: {}, visuals: [], coverage: {}};
  const lesson = renderToString(createElement(LessonRun, {bundle, learning, onClose: () => {}}));
  assert.ok(lesson.includes('A0 · Глава'));
  assert.ok(lesson.includes('Выйти из урока'));
  assert.ok(lesson.includes(chapter.sections[0].title));
  assert.ok(lesson.includes('Полное объяснение'));
  assert.ok(lesson.includes('Дальше'));
  assert.match(lesson, /Часть .*1.* из /);
  const short = {...chapter, sections: [{...chapter.sections[0], body: ['Краткое правило.']}], exercises: []};
  const compact = renderToString(createElement(LessonRun, {bundle: {...bundle, chapter: short}, learning, onClose: () => {}}));
  assert.equal(compact.match(/aria-label="Послушать"/g)?.length, 2);

  const phrases = deepChapters.filter(item => item.profile === 'phrase');
  assert.equal(phrases.length, 12);
  for (const phrase of phrases) {
    const html = renderToStaticMarkup(createElement(LessonRun, {
      bundle: {...bundle, chapter: phrase}, learning, onClose: () => {},
    }));
    const example = phrase.examples[0];
    const ro = html.indexOf(escaped(example.ro));
    const ru = html.indexOf(escaped(example.ru), ro);
    const heading = html.indexOf(`<h2>${escaped(phrase.sections[0].title)}</h2>`);
    assert.ok(ro >= 0 && ru > ro && heading > ru, phrase.id);
  }
});

const escaped = (value: string) => renderToStaticMarkup(createElement('span', null, value)).slice(6, -7);

test('the explanation renders every bundled visual, self-check, timeline interval, vocabulary item and source', () => {
  let checks = 0;
  let timelines = 0;
  for (const chapter of deepChapters) {
    const visuals = visualsForChapter(chapter.id);
    const sources = Object.fromEntries(chapter.sourceIds.map(id => [id, deepSources[id]]));
    const html = renderToStaticMarkup(createElement(LessonArticle, {chapter, visuals, sources}));
    assert.deepEqual([...html.matchAll(/data-visual-id="([^"]+)"/g)].map(match => match[1]).sort(),
      visuals.map(visual => visual.id).sort(), chapter.id);
    for (const visual of visuals) {
      if (visual.check) {
        checks++;
        assert.ok(html.includes(escaped(visual.check.prompt)), visual.id);
      }
      if (visual.kind === 'timeline') {
        timelines++;
        for (const node of visual.frames[0].nodes) {
          if (node.end !== undefined) {
            assert.ok(html.includes(`left:${node.at}%;width:${node.end - node.at!}%`), visual.id);
          }
        }
      }
    }
    const entries = html.match(/<dl class="rl-lesson-vocabulary">([\s\S]*?)<\/dl>/)?.[1].split('</div>') ?? [];
    for (const [index, {ro, ru, note}] of (chapter.vocabulary ?? []).entries()) {
      const entry = entries[index] ?? '';
      assert.ok(entry.includes(escaped(ro)) && entry.includes(escaped(ru)), `${chapter.id} · ${ro}`);
      if (note) assert.ok(entry.includes(escaped(note)), ro);
    }
    for (const source of [...Object.values(sources), ...chapter.ruleReferences ?? []]) {
      assert.ok(html.includes(`href="${escaped(source.url)}"`) && html.includes(escaped(source.title)), chapter.id);
    }
  }
  assert.equal(checks, 64);
  assert.equal(timelines, 8);
});

test('authored practice translations and visible words preserve their language and omit hidden answers', () => {
  let translations = 0;
  for (const chapter of deepChapters) {
    for (const exercise of chapter.exercises.filter(exercise => exercise.mode === 'practice' && exercise.translation)) {
      const html = renderToStaticMarkup(createElement(LessonLanguageHelp, {
        help: {...visibleLanguageSupport([exercise.prompt, exercise.context ?? '', ...exercise.choices ?? []], chapter.id),
          translation: exercise.translation},
      }));
      assert.ok(html.includes(escaped(exercise.translation!)), exercise.id);
      translations++;
    }
  }
  assert.equal(translations, 33);
  for (const number of ['01', '03', '05', '09', '11']) {
    const item = chapter.exercises.find(exercise => exercise.id === 'G.A0.01.practice.' + number)!;
    assert.match(item.translation!, /[а-яё]/iu, item.id);
    assert.doesNotMatch(item.translation!, /\p{Script=Latin}/u, item.id);
  }
  const exercise = {...chapter.exercises[0], prompt: 'Дополните Sunt la gară.', context: undefined, choices: undefined,
    translation: undefined, answers: ['mâine']};
  const help = renderToStaticMarkup(createElement(LessonLanguageHelp, {help: visibleLanguageSupport([exercise.prompt], chapter.id)}));
  assert.match(help, /lang="ro"[^>]*>gară<\/span>.*вокзал/);
  assert.doesNotMatch(help, /mâine|завтра/);
  const prompt = renderToStaticMarkup(createElement(LessonPrompt, {text: exercise.prompt}));
  assert.match(prompt, /^Дополните <span[^>]*lang="ro"[^>]*>Sunt la gară\.<\/span>$/);
});

test('перевод скрывает ответы, варианты выбора и лишние слова в пояснениях', () => {
  const support = visibleLanguageSupport(['Sunt la gară.'], chapter.id);
  assert.ok(support.words.length);
  const words = support.words.map(word => ({
    ...word, entry: {...word.entry, ru: 'просыпаюсь · mă trezesc, sunt, De obicei'},
  }));
  const html = renderToStaticMarkup(createElement(LessonLanguageHelp, {
    help: {...support, words, translation: 'Вариант de obicei'},
    exercise: {kind: 'gap', answers: ['mă trezesc']}, options: ['de obicei', 'sunt'],
  }));
  assert.match(html, /просыпаюсь · … …, …, … …/u);
  assert.doesNotMatch(html, /trezesc|obicei/iu);
});

test('listening hides the dictation and offers two labelled speeds until the answer', async () => {
  const {LessonAudio} = await import('../app/screens/lesson-audio.tsx');
  const item = {...chapter.exercises[0], audio: 'Puteți repeta?'};
  const render = (answered: boolean) => renderToStaticMarkup(createElement(LessonAudio, {item, answered}));
  const prompt = render(false);
  assert.match(prompt, /Послушать в обычном темпе/);
  assert.match(prompt, /Послушать медленно/);
  assert.match(prompt, /class="rl-lesson-shortcut">Ctrl \+ Пробел/);
  assert.doesNotMatch(prompt, /Puteți repeta/);
  assert.match(render(true), /lang="ro">Puteți repeta\?/);
});

test('the summary uses an available check, then the next learn route when there are no checks', async () => {
  const {lessonDestination} = await import('../lib/course/lesson-display.ts');
  const now = Date.now();
  const next = deepChapters.find(item => item.id === 'G.A0.02')!.id;
  assert.deepEqual(lessonDestination(chapter, [], now, next), {
    page: 'deep-practice', id: chapter.id + '~control', label: 'Проверить себя',
  });
  const practice = {...chapter, exercises: chapter.exercises.filter(item => item.mode === 'practice')};
  assert.equal(lessonDestination(practice, [], now, next).page, 'learn');
  assert.equal(lessonDestination(practice, [], now, next).id, next);
  assert.equal(lessonDestination(practice, [], now).label, undefined);
});

test('the saved spelling pair explains missing marks without changing the grade', async () => {
  const {lessonReason, lessonDetail} = await import('../lib/course/lesson-display.ts');
  const item = {...chapter.exercises[0], kind: 'gap' as const, explanation: 'Ответ подходит по смыслу.'};
  const two = {...item, explanation: 'Эта фраза звучит утром. Вечером говорят Bună seara!'};
  const reason = lessonReason(two, '', '', 'incorrect');
  assert.equal(reason, 'Эта фраза звучит утром.');
  assert.equal(lessonDetail(two, reason), 'Вечером говорят Bună seara!');
  assert.notEqual(lessonDetail(item, item.explanation), item.explanation);
  assert.match(lessonReason(item, 'Buna', 'Bună', 'correct'), /диакритика/);
  assert.equal(lessonReason(item, 'Bună', 'Bună', 'correct'), item.explanation);
  assert.equal(lessonReason(item, 'Bunâ', 'Bună', 'incorrect'), item.explanation);
});
