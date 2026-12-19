import assert from 'node:assert/strict';
import {register} from 'node:module';
import {test, type TestContext} from 'node:test';
import {createElement, isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import type {WordBankProps} from '../app/ds/WordBank.tsx';
import {ActiveStudySession} from '../lib/course/active-study-session.ts';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {orderedOptions} from '../lib/course/exercise-order.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {newLearningEvent} from '../lib/course/learning-event.ts';
import {practiceTiles, readPracticeDraft, savePracticeDraft} from '../lib/course/practice-draft.ts';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import {recordStudySessionAttempt, saveStoredStudySession, startStudySession, studySessionReport} from '../lib/course/study-session-core.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {DeepPracticeView} = await import('../app/components/DeepCourse.tsx');
const {default: LearningSession} = await import('../app/components/LearningSession.tsx');
const {WordBank} = await import('../app/ds/WordBank.tsx');
const chapter = deepChapterMap.get('G.A0.09')!;
const item = chapter.exercises.find(exercise => exercise.id === 'G.A0.09.practice.03')!;

test('T3 восстанавливает каждый ключ в порядке плиток урока, другие шаблоны не меняются', () => {
  for (const exercise of deepChapters.flatMap(c => c.exercises).filter(e => e.template === 'T3')) {
    for (const answer of exercise.answers) {
      const tiles = practiceTiles(exercise, answer)!;
      assert.deepEqual(tiles.tokens, orderedOptions(exercise.tokens!, exercise.id));
      assert.ok(tiles.selectedIndices, exercise.id);
      assert.equal(tiles.phrase(tiles.selectedIndices), answer);
    }
  }
  for (const template of ['T5', 'T7', undefined] as const) {
    assert.equal(practiceTiles({...item, template}, ''), undefined);
  }
});

test('одинаковые и составные плитки занимают отдельные позиции', () => {
  const exercise = {...item, tokens: ['la', 'la mare', 'la', 'acum']};
  const tiles = practiceTiles(exercise, 'la la mare la')!;
  assert.equal(new Set(tiles.selectedIndices).size, 3);
  const second = tiles.tokens.lastIndexOf('la');
  assert.deepEqual(practiceTiles(exercise, 'la', [second])?.selectedIndices, [second]);
  assert.equal(practiceTiles(exercise, 'la la la')?.selectedIndices, null);
  assert.equal(practiceTiles(exercise, 'la  mare')?.selectedIndices, null);
});

type Element = ReactElement<Record<string, unknown>>;
function elements(tree: ReactNode): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  return isValidElement<Record<string, unknown>>(tree) ? [tree, ...elements(tree.props.children as ReactNode)] : [];
}

function fixture(t: TestContext, short: boolean, draft: string, confirmed = false) {
  const storage = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  };
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {
    sessionStorage, setInterval() {}, clearInterval() {}, addEventListener() {}, removeEventListener() {},
  }});
  t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });
  const scope = 'a'.repeat(64);
  const id = chapter.id + (short ? '~5' : '~practice');
  const snapshot = emptySnapshot();
  const prior: StudyEvidence = {
    id: 'previous', at: new Date().toISOString(), chapterVersion: DEEP_VERSION, rules: GRADING_RULES,
    action: 'attempt', chapterId: chapter.id, exerciseId: item.id, mode: item.mode, familyId: item.familyId,
    objectiveId: item.objectiveId, answer: draft, status: 'incorrect', assisted: false, skill: 'grammar',
  };
  if (confirmed) snapshot.study.push(prior);
  if (short) {
    const round = startStudySession({id, source: chapter.id, size: 5}, [], scope,
      {chapters: [{...chapter, exercises: [item]}], now: Date.parse(prior.at)})!;
    saveStoredStudySession(sessionStorage, confirmed
      ? recordStudySessionAttempt(round, prior, [chapter]) : {...round, draft});
  } else {
    savePracticeDraft(scope, id, {version: DEEP_VERSION, mode: 'practice', ids: [item.id], index: 0,
      answer: draft, help: false, wordHelp: false, receipt: confirmed ? prior.id : ''});
  }
  const sent: LearningEvent[] = [];
  function sendPrepared(event: LearningEvent) {
    sent.push(event);
    const payload = validateStudyPayload(event.payload, deepChapterMap, snapshot.study, event.at, () => undefined);
    const receipt = {...event, payload: {...payload, rules: GRADING_RULES}};
    snapshot.study = [...snapshot.study, {...receipt.payload, id: event.id, at: event.at} as StudyEvidence];
    return receipt;
  }
  const learning: Learning = {
    snapshot, accountScope: scope, status: 'saved', whenQueued: async () => true,
    sendPrepared, send: (type, payload) => sendPrepared(newLearningEvent(type, payload)),
    conflicts: [], hasPending: false, hasSnapshot: true, error: '', recoveryWarning: '',
    retry: async () => {}, restore: async () => {}, receipts: async () => [],
    lookupReceipts: async () => ({events: [], queuedEventIds: new Set<string>()}),
    exportProgress: async () => ({events: [], conflicts: [], partial: false, partialReason: ''}),
    exportConflicts: () => {},
  };
  const navigate = t.mock.fn();
  function open() {
    const screen = mount();
    const sessionMemory = new ActiveStudySession();
    const view = short ? LearningSession({id, learning, navigate, sessionMemory})
      : DeepPracticeView({id, learning, navigate});
    const render = (): Element[] => {
      const tree = screen.render(view.type, view.props);
      screen.commit();
      return elements(tree);
    };
    const bank = () => {
      const nodes = elements(render().find(n => n.type === 'form'));
      assert.ok(!nodes.some(n => n.type === 'input' || n.type === 'textarea'
        || String(n.props.className).endsWith('-diacritics')));
      const node = nodes.find(n => n.type === WordBank);
      assert.ok(node);
      return node.props as WordBankProps;
    };
    const select = (...words: string[]) => {
      const {tokens, onChange} = bank();
      const indices = words.map(word => tokens.indexOf(word));
      assert.ok(!indices.includes(-1));
      onChange(indices);
    };
    const click = (label: string) => {
      const button = render().find(n => n.type === 'button' && (n.props.children === label
        || Array.isArray(n.props.children) && n.props.children[0] === label));
      assert.ok(button && !button.props.disabled, label);
      (button.props.onClick as () => void)();
    };
    const submit = () => {
      const form = render().find(n => n.type === 'form')!;
      (form.props.onSubmit as (event: unknown) => void)({preventDefault() {}});
    };
    return {bank, click, render, select, submit, sessionMemory, unmount: screen.unmount};
  }
  function restoreLegacyHint() {
    const draft = readPracticeDraft(scope, id, chapter, 'practice', snapshot.study);
    assert.equal(draft.answer, 'Bună seara!');
    savePracticeDraft(scope, id, {...draft, help: true});
  }
  return {open, sent, snapshot, restoreLegacyHint};
}

for (const short of [false, true]) {
  const name = short ? 'Короткое занятие' : 'Практика';
  test(name + ' · старый ответ показывается дословно с сохранённой оценкой', t => {
    const {open, sent} = fixture(t, short, 'Buna seara', true);
    const view = open();
    assert.equal(view.bank().checked, true);
    assert.deepEqual(view.bank().selectedIndices, []);
    assert.ok(view.render().some(n => short
      ? n.props.className === 'session-feedback incorrect' : n.props['data-grade'] === 'incorrect'));
    assert.equal(sent.length, 0);
    assert.ok(view.render().some(n => n.props.lang === 'ro' && n.props.children === 'Buna seara'),
      item.id + ' · старый ответ должен отображаться дословно с lang="ro"');
    view.unmount();
  });

  test(name + ' · сборка, снятие, возврат с подсказкой и сохранённая оценка', async t => {
    const {open, sent, snapshot, restoreLegacyHint} = fixture(t, short, 'Bună');
    let view = open();
    const {tokens, selectedIndices} = view.bank();
    assert.deepEqual(selectedIndices, [tokens.indexOf('Bună')]);
    view.select();
    view.submit();
    assert.equal(sent.length, 0);
    if (short) view.click('Подсказка');
    else assert.ok(!view.render().some(n => n.type === 'button' && /подсказк/i.test(String(n.props.children))));
    view.select('Bună', 'seara!');
    view.render();
    await Promise.resolve();
    view.unmount();
    if (!short) restoreLegacyHint();
    view = open();
    if (!short) {
      assert.ok(!view.render().some(n => n.type === WordBank));
      view.click('Продолжить с помощью');
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(sent.at(-1)?.payload.action, 'help');
      assert.equal(sent.at(-1)?.payload.targetId, item.id);
    }
    assert.deepEqual(view.bank().selectedIndices, [tokens.indexOf('Bună'), tokens.indexOf('seara!')]);
    view.submit();
    assert.equal(sent.at(-1)?.payload.answer, 'Bună seara!');
    assert.equal(sent.at(-1)?.payload.assisted, true);
    assert.equal(snapshot.study.at(-1)?.status, 'correct');
    assert.equal(view.bank().checked, true);
    if (short) assert.equal(studySessionReport(view.sessionMemory.read()!).independent, 0);
    await Promise.resolve();
    view.unmount();
    view = open();
    assert.equal(view.bank().checked, true);
    assert.match(renderToStaticMarkup(createElement(WordBank, view.bank())), /Убрать «seara!»/);
    view.unmount();
  });

  test(name + ' · несобираемый черновик нельзя отправить, повтор после ошибки идёт с помощью', t => {
    const {open, sent} = fixture(t, short, 'Buna seara');
    const view = open();
    assert.deepEqual(view.bank().selectedIndices, []);
    assert.equal(view.render().find(n => n.props.type === 'submit')?.props.disabled, true);
    view.submit();
    assert.equal(sent.length, 0);
    view.select('dimineața!');
    view.submit();
    assert.equal(sent.at(-1)?.payload.assisted, false);
    view.click(short ? 'К повтору ошибок' : 'Исправить после разбора · только тренировка');
    assert.deepEqual(view.bank().selectedIndices, []);
    view.select('Bună', 'seara!');
    view.submit();
    assert.equal(sent.at(-1)?.payload.assisted, true);
    view.unmount();
  });
}
