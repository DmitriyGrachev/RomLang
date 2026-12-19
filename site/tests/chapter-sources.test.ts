import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { pageHref } from '../app/shell/routing.ts';
import { deepChapters } from '../lib/course/deep.ts';
import { grammarEntry } from '../lib/course/grammar-tables/catalog.ts';
import { ruleLinks } from '../lib/course/grammar-tables/registry.ts';
import { mount } from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const hooks = new URL('./fixtures/lesson-hook-harness.mjs', import.meta.url);
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(name, context, next) {
    if (name === 'react' && context.parentURL?.endsWith('/screens/reference-text.tsx')) {
      return next('${hooks.href}', context);
    }
    return next(name, context);
  }
`), import.meta.url);
const { LessonReading } = await import('../app/screens/lesson-reading.tsx');
const { ChapterSources } = await import('../app/screens/reference-text.tsx');

test('Чтение показывает все правила главы и их источники в порядке реестра', async t => {
  const view = mount();
  t.after(() => view.unmount());
  const render = (chapter: typeof deepChapters[number]) => {
    const dialog = LessonReading({ chapter, visuals: [], sources: {}, onClose() {} });
    const section = dialog.props.children.find((child: ReactElement) => child.type === ChapterSources);
    assert.ok(section, chapter.id);
    return view.render(section.type, section.props);
  };
  const first = deepChapters.find(chapter => chapter.id === 'G.A1.02')!;
  assert.equal(render(first), null);
  view.commit();
  await t.waitFor(() => assert.ok(render(first)));

  for (const chapter of deepChapters) {
    const expected = ruleLinks.filter(link => link.layer === 'deep' && link.targetId === chapter.id)
      .flatMap(({ ruleId }) => {
        const article = grammarEntry(ruleId)?.article;
        assert.ok(article, ruleId);
        return [pageHref('grammar-tables', ruleId), article.source.url,
          ...(article.additionalSources ?? []).map(source => source.url)];
      });
    const html = renderToStaticMarkup(render(chapter));
    const links = Array.from(html.matchAll(/href="([^"]+)"/g), match => match[1].replaceAll('&amp;', '&'));
    assert.deepEqual(links, expected, chapter.id);
    if (!expected.length) assert.equal(html, '', chapter.id);
  }
});
