import assert from 'node:assert/strict';
import {register, registerHooks} from 'node:module';
import {test} from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {mount} from './fixtures/lesson-hook-harness.mjs';
import {emptySnapshot} from '../lib/course/record-engine.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react' && /\/(LifeLesson|LifeView)\.tsx$/.test(context.parentURL ?? '')) {
      return {shortCircuit: true, url: new URL('./fixtures/lesson-hook-harness.mjs', import.meta.url).href};
    }
    return next(specifier, context);
  },
});
const {AppShell} = await import('../app/shell/AppShell.tsx');
const {focusSessionHeading} = await import('../app/components/LearningSession.tsx');
const {LifeLesson} = await import('../app/screens/LifeLesson.tsx');
const {LifeView} = await import('../app/components/LifeView.tsx');
hooks.deregister();

function shell(page: string) {
  return mount().render(AppShell, {
    page, modalLesson: false, sync: null, reviewCount: 0, navigate() {}, onExitLesson() {},
    children: 'screen', saveStatus: null, signInHref: null, legacyFocus: true,
  });
}

test('life and diagnostic avoid the always-light surface, including retained content', () => {
  for (const page of ['life', 'diagnostic']) {
    const html = renderToStaticMarkup(shell(page));
    assert.match(html, /rl-themed-surface/);
    assert.doesNotMatch(html, /rl-legacy-surface/);
  }
  assert.match(renderToStaticMarkup(shell('examB2')), /rl-legacy-surface/);
});

test('phone restores the path offset once and clamps it above the bottom menu', () => {
  const saved = {target: 'row', offset: 200};
  Object.assign(globalThis, {window: {history: {state: {pathReturn: saved}}}, getComputedStyle: () => ({overflowY: 'auto'})});
  const moves: number[] = [];
  const pane = {
    contains: () => true, getBoundingClientRect: () => ({top: 52, bottom: 770}),
    scrollBy: ({top}: ScrollToOptions) => moves.push(top!),
  };
  const target = {id: 'row', getBoundingClientRect: () => ({top: 300, bottom: 380, height: 80})};
  const content = shell('course').props.children.at(-1);
  const focus = () => content.props.onFocus({currentTarget: pane, target});
  focus();
  focus();
  saved.offset = 800;
  shell('course').props.children.at(-1).props.onFocus({currentTarget: pane, target});
  assert.deepEqual(moves, [100, -390]);
});

test('session uses the visible pane for feedback and results, window on desktop', () => {
  const moves: number[] = [];
  const desktop: number[] = [];
  let overflowY = 'auto';
  Object.assign(globalThis, {
    window: {innerHeight: 844, scrollBy: ({top}: ScrollToOptions) => desktop.push(top!)},
    document: {querySelector: () => null}, getComputedStyle: () => ({overflowY}),
  });
  const pane = {
    getBoundingClientRect: () => ({top: 52, bottom: 770}),
    scrollBy: ({top}: ScrollToOptions) => moves.push(top!),
  };
  const heading = {
    focus() {}, closest: (selector: string) => selector === '.rl-shell-content' ? pane : null,
    getBoundingClientRect: () => ({top: 760, bottom: 800, height: 40}),
  } as unknown as HTMLHeadingElement;
  focusSessionHeading(heading);
  focusSessionHeading(heading, true);
  overflowY = 'visible';
  focusSessionHeading(heading);
  focusSessionHeading(heading, true);
  assert.deepEqual(moves, [612, 684]);
  assert.deepEqual(desktop, [736]);
});

test('life links reach training and B2 and starting a round resets both scroll positions', () => {
  const calls: string[] = [];
  Object.assign(globalThis, {
    window: {scrollTo: () => calls.push('window')},
    document: {querySelector: (selector: string) => selector === '.rl-shell-content'
      ? {scrollTo: () => calls.push('pane')} : null},
  });
  const props = {learning: {snapshot: emptySnapshot()}, navigate: (page: string) => calls.push(page)};
  const list = mount().render(LifeView, props);
  const links = list.props.children.props.children[1].props.children.at(-1);
  for (const link of links.props.children) link.props.onClick();
  const lesson = mount().render(LifeLesson, {...props, unit: {id: 'test', exercises: [{id: 'one'}]}});
  lesson.props.children[4].props.children[1].props.onClick();
  assert.deepEqual(calls, ['training', 'examB2', 'pane', 'window']);
});
