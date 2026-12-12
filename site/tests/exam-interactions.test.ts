import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import type {Learning} from '../app/components/useLearning';
import {examPapers, examProfile} from '../lib/course/exams.ts';
import {CLOCK_RETRY} from '../lib/course/learning-event.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data:{lessonInteractions:true, examInteractions:true}});
const {default: ExamLab} = await import('../app/components/ExamLab.tsx');

function elements(tree: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(tree)) return [];
  return [tree, ...elements(tree.props.children as ReactNode)];
}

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
