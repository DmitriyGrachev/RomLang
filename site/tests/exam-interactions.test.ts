import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import type {Learning} from '../app/components/useLearning';
import type {ExamSession} from '../lib/course/exam-types.ts';
import {examScores} from '../lib/course/exam-engine.ts';
import {examPapers, examProfile, fullExamPapers, fullExamProfile} from '../lib/course/exams.ts';
import {CLOCK_RETRY} from '../lib/course/learning-event.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data:{lessonInteractions:true, examInteractions:true}});
const {default: ExamLab} = await import('../app/components/ExamLab.tsx');

function elements(tree: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(tree)) return [];
  return [tree, ...elements(tree.props.children as ReactNode)];
}

test('ExamLab hides the entire timed part until the local clock reaches its start', t => {
  const start = Date.UTC(2026, 0, 1, 10, 30, 20);
  let now = start - 19_000;
  t.mock.method(Date, 'now', () => now);
  let tick = () => {};
  t.mock.method(globalThis, 'setInterval', (callback: () => void) => { tick = callback; });
  const paper = examPapers[1];
  const session = {
    id:'timed', paper, profile:examProfile, partIndex:1, partStartedAt:new Date(start).toISOString(),
    startedAt:new Date(start-1800_000).toISOString(), answers:{}, results:{}, reviews:[],
    mode:'timed', novel:true, assisted:false,
  };
  const learning = {snapshot:{exams:{timed:session}}, status:'saved'} as unknown as Learning;
  const view = mount().render(ExamLab, {learning, id:session.id, navigate:()=>{}});
  const attempt = mount();
  const render = () => elements(attempt.render(view.type, view.props));
  const waiting = render();
  assert.match((waiting.find(e => e.props.role === 'status')!.props.children as string[]).join(''), /через 19 с/);
  assert.equal(waiting.some(e => e.props.part === 'language'), false);
  assert.equal(waiting.filter(e => e.type === 'button').length, 1);
  attempt.commit();
  now = start;
  tick();
  assert.equal(render().find(e => e.props.part === 'language')?.props.remaining, 2700);
  attempt.unmount();
});

test('ExamLab retains unsent writing across renders and retries the latest text after clock skew', () => {
  const paper = examPapers[1];
  const itemId = paper.writing[0].id;
  const startedAt = new Date().toISOString();
  const session = {
    id:'timed', paper, profile:examProfile, partIndex:2, partStartedAt:startedAt, startedAt,
    answers:{[itemId]:'A'}, results:{}, reviews:[], mode:'timed', novel:true, assisted:false,
  };
  let blocked = true;
  const sent: unknown[] = [];
  const learning = {
    snapshot:{exams:{timed:session}}, status:'saved',
    send(_type: string, payload: Record<string,unknown>) {
      if (blocked) throw new Error(CLOCK_RETRY);
      sent.push(payload);
    },
  } as unknown as Learning;
  const view = mount().render(ExamLab, {learning, id:session.id, navigate:()=>{}});
  const attempt = mount();
  const render = () => elements(attempt.render(view.type, view.props));
  const editor = () => render().find(node => node.props.task === paper.writing[0])!.props;
  const retry = () => render().find(node => node.props.children === 'Повторить отправку ответов');
  for (const value of ['B', 'Bună ziua!']) {
    (editor().onAnswer as (text:string) => void)(value);
    assert.equal(editor().value, value);
    assert.ok(retry());
    assert.equal(session.answers[itemId], 'A');
  }
  blocked = false;
  (retry()!.props.onClick as () => void)();
  assert.deepEqual(sent, [{sessionId:session.id, action:'answer', itemId, answer:'Bună ziua!'}]);
  assert.equal(retry(), undefined);
});

function screenText(tree: ReactNode): string {
  if (Array.isArray(tree)) return tree.map(screenText).join('');
  if (isValidElement<{children: ReactNode}>(tree)) return screenText(tree.props.children);
  return typeof tree === 'string' || typeof tree === 'number' ? String(tree) : '';
}

function submitted(format: 'written' | 'full', variant: number, at: string): ExamSession {
  const full = format === 'full';
  const paper = (full ? fullExamPapers : examPapers).filter(p => p.kind === 'reserve')[variant];
  const profile = full ? fullExamProfile : examProfile;
  const submittedAt = new Date(Date.parse(at) + 3600000).toISOString();
  const id = format + variant;
  const parts: ('writing' | 'speaking')[] = full ? ['writing', 'speaking'] : ['writing'];
  const objective = {score:16, correct:16, total:20, submittedAt, secondsUsed:300, answers:{}};
  const writing = {...objective, score:null, correct:null, total:null,
    answers:Object.fromEntries(paper.writing.map(task => [task.id, 'Un text.']))};
  return {
    id, startId:id, exposurePolicy:2, paper, profile, startedAt:at, partStartedAt:at, submittedAt,
    partIndex:profile.parts.length, mode:'timed', novel:true, assisted:false, listens:{}, recordingIds:[], answers:{},
    results:{reading:objective, language:objective, writing, ...(full && {listening:objective, speaking:writing})},
    reviews:parts.map(part => ({
      id:id+part, part, at:submittedAt, source:'teacher-reported', total:16, scores:{}, comment:'',
    })),
  };
}

function overview(...attempts: ExamSession[]) {
  const exams = Object.fromEntries(attempts.map(s => [s.id, s]));
  const learning = {snapshot:{exams}} as unknown as Learning;
  const visits: unknown[][] = [];
  const view = mount().render(ExamLab, {learning, navigate:(...args: unknown[])=>visits.push(args)});
  const [written, full] = elements(view).filter(e =>
    e.type === 'p' && /^(Письменный профиль|Пять компонентов) · нужно/.test(screenText(e)));
  const links = elements(view).filter(e => e.type === 'button' && screenText(e).startsWith('Подходит ·'));
  return {written:screenText(written), full:screenText(full), text:screenText(view), links, visits};
}

test('ExamLab shows separate targets before opening either format and counts a shared reserve only once', () => {
  const initial = overview();
  assert.ok(initial.text.indexOf('общий резерв') >= 0);
  for (const target of ['48/60', '80/100', 'по одному резервному варианту']) {
    assert.ok(initial.text.includes(target));
    assert.ok(initial.text.indexOf(target) < initial.text.indexOf('Начать с таймером'));
    assert.ok(initial.text.indexOf(target) < initial.text.indexOf('Выбрать пять компонентов'));
  }
  const first = submitted('written', 0, '2026-01-01T10:00:00Z');
  const second = submitted('full', 1, '2026-01-02T10:00:00Z');
  const repeat = submitted('full', 0, '2026-01-03T10:00:00Z');
  const mixed = overview(first, second, repeat);
  assert.match(mixed.text, /Новых вариантов нет/);
  assert.match(mixed.written, /попыток — 1 из 2/);
  assert.match(mixed.full, /попыток — 1 из 2/);
  for (const link of mixed.links) (link.props.onClick as () => void)();
  assert.deepEqual(mixed.visits, [['exam-lab', first.id], ['exam-lab', second.id]]);
  assert.doesNotMatch(mixed.text, /профиля выполнен|компонентов выполнен/);
  const written = overview(first, submitted('written', 1, second.startedAt));
  assert.match(written.written, /профиля выполнен/);
  assert.match(written.full, /попыток — 0 из 2/);
});

test('After both full starts, only the qualified 88/100 attempt is linked to the full target', () => {
  const first = submitted('full', 0, '2026-01-01T10:00:00Z');
  const second = submitted('full', 1, '2026-01-02T10:00:00Z');
  for (const session of [first, second]) {
    for (const part of ['listening', 'reading', 'language'] as const) {
      session.results[part] = {...session.results[part]!, correct:20, score:20};
    }
    for (const review of session.reviews) {
      review.total = session === first ? 14 : review.part === 'speaking' ? 12 : 16;
    }
    assert.equal(examScores(session).total, 88);
  }
  assert.equal(overview(first).links.length, 0);
  const result = overview(first, second);
  assert.match(result.full, /попыток — 1 из 2/);
  assert.equal(result.links.length, 1);
  const [link] = result.links;
  assert.ok(screenText(link).includes(first.paper.title));
  assert.ok(result.text.indexOf(screenText(link)) > result.text.indexOf(result.full));
  (link.props.onClick as () => void)();
  assert.deepEqual(result.visits, [['exam-lab', first.id]]);
});

test('Five components require separate Bucharest days, independent work and both teacher reviews', () => {
  const first = submitted('full', 0, '2026-01-01T10:00:00Z');
  const second = submitted('full', 1, '2026-01-01T22:00:00Z');
  const both = overview(first, second);
  assert.match(both.full, /компонентов выполнен/);
  assert.match(both.written, /попыток — 0 из 2/);
  const sameDay = overview(first, submitted('full', 1, '2026-01-01T21:59:59Z'));
  assert.match(sameDay.full, /попыток — 2 из 2. Разных дней — 1 из 2/);
  assert.match(overview(first, {...second, assisted:true}).full, /попыток — 1 из 2/);
  for (const review of second.reviews) {
    const reviews = second.reviews.map(r => r === review ? {...r, source:'self' as const} : r);
    assert.match(overview(first, {...second, reviews}).full, /попыток — 1 из 2/);
    const downgraded = [...second.reviews, {...review, id:'later', total:15}];
    assert.match(overview(first, {...second, reviews:downgraded}).full, /попыток — 1 из 2/);
  }
});
