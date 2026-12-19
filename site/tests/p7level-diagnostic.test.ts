import assert from 'node:assert/strict';
import { register, registerHooks } from 'node:module';
import test from 'node:test';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { mount } from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react' && context.parentURL?.endsWith('/screens/DiagnosticPage.tsx')) {
      return { shortCircuit: true, url: new URL('./fixtures/lesson-hook-harness.mjs', import.meta.url).href };
    }
    return next(specifier, context);
  },
});
const { StudyDiagnostic } = await import('../app/components/StudyDiagnostic.tsx');
hooks.deregister();

type Controls = {
  children?: ReactNode;
  className?: string;
  type?: string;
  value?: string;
  disabled?: boolean;
  onClick?: () => void;
  onChange?: (event: { target: { value: string } }) => void;
  onSubmit?: (event: { preventDefault(): void }) => void;
};

function elements(tree: ReactNode): ReactElement<Controls>[] {
  return Children.toArray(tree).flatMap(node => isValidElement<Controls>(node)
    ? [node, ...elements(node.props.children)] : []);
}

function screen(levelId?: string, mistakeAt = 2) {
  const instance = mount();
  const routes: string[][] = [];
  const events: { chapterId: string; exerciseId: string; answer: string }[] = [];
  let fail = false;
  const learning = {
    snapshot: { study: [] },
    send(type: string, payload: typeof events[number] & { action: string; assisted: boolean }) {
      assert.equal(type, 'study');
      assert.equal(payload.action, 'attempt');
      assert.equal(payload.assisted, false);
      if (fail) throw new Error('Повтори отправку');
      events.push(payload);
      return { payload: { status: events.length === mistakeAt ? 'wrong' : 'correct',
        novel: events.length !== 1, assisted: events.length === 3 } };
    },
  };
  function render() {
    const tree = instance.render(StudyDiagnostic, { learning, navigate: (...args: string[]) => routes.push(args), levelId });
    instance.commit();
    const nodes = elements(tree);
    const primary = nodes.filter(node => node.props.className === 'rl-diag-primary');
    assert.equal(primary.length, 1);
    const find = (tag: string) => nodes.find(node => node.type === tag)?.props;
    return {
      html: renderToStaticMarkup(tree),
      primary: primary[0].props,
      find,
      restart: nodes.find(node => node.props.children === 'Выбрать другой уровень')?.props.onClick,
      submit: () => find('form')!.onSubmit!({ preventDefault() {} }),
    };
  }
  return { render, routes, events, fail: (value: boolean) => { fail = value; } };
}

test('diagnostic preserves old level links and allows changing the level or opening the path', () => {
  for (const level of ['A0', 'A1', 'A2', 'B1', 'B2', 'C2', undefined]) {
    const page = screen(level);
    const initial = page.render();
    assert.equal(initial.find('select')?.value, !level || level === 'C2' ? 'A0' : level);
    initial.find('select')!.onChange!({ target: { value: 'A2' } });
    page.render().find('button')!.onClick!();
    page.render().find('button')!.onClick!();
    assert.deepEqual(page.routes, [['route', 'A2']]);
    assert.equal(page.events.length, 0);
  }
});

test('diagnostic keeps failed answers and counts only saved independent successes', () => {
  const page = screen('A1');
  page.render().primary.onClick!();
  let step = page.render();
  const total = Number(step.html.match(/Задание 1 из (\d+)/)?.[1]);
  assert(total >= 4 && total <= 8);
  for (let i = 0; i < total; i++) {
    assert.equal(step.primary.disabled, true);
    step.submit();
    assert.equal(page.events.length, i);
    const control = step.find('textarea') ?? step.find('input')!;
    const answer = control.value || 'Știu puțin.';
    control.onChange!({ target: { value: answer } });
    step = page.render();
    if (!i) {
      page.fail(true);
      step.submit();
      step = page.render();
      assert.match(step.html, /role="alert">Повтори отправку/);
      assert.equal(step.primary.disabled, false);
      page.fail(false);
    }
    step.submit();
    assert.equal(page.events[i].answer, answer);
    step = page.render();
    assert.doesNotMatch(step.html, /role="alert"/);
  }
  assert.equal(new Set(page.events.map(e => e.exerciseId)).size, total);
  assert(step.html.includes(`Верно ${total - 1} из ${total}`));
  assert(step.html.includes(`без помощи — ${total - 3}`));
  step.primary.onClick!();
  assert.deepEqual(page.routes, [['deep', page.events[1].chapterId]]);
});

test('a clean run opens the chosen path and allows a fresh check', () => {
  const page = screen('A0', 0);
  page.render().primary.onClick!();
  let step = page.render();
  while (step.find('form')) {
    assert(page.events.length < 8);
    const input = step.find('input') ?? step.find('textarea')!;
    input.onChange!({ target: { value: input.value || 'Bună!' } });
    page.render().submit();
    step = page.render();
  }
  assert(page.events.length > 0);
  assert.match(step.html, /Все ответы верны/);
  step.primary.onClick!();
  assert.deepEqual(page.routes, [['route', 'A0']]);
  step.restart!();
  assert.equal(page.render().find('select')?.value, 'A0');
  page.render().primary.onClick!();
  assert.match(page.render().html, /Задание 1 из/);
});
