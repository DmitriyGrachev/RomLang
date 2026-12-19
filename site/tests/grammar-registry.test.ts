import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { grammarEntry, grammarSections } from '../lib/course/grammar-tables/catalog.ts';
import { materialsForRule, ruleIdsForMaterial, ruleLinks } from '../lib/course/grammar-tables/registry.ts';
import type { GrammarArticle } from '../lib/course/grammar-tables/types.ts';

const articles = grammarSections.flatMap(s => s.articles);

function checkSource({ source, id }: Partial<GrammarArticle>) {
  assert(source, id);
  assert(source.title.trim(), id);
  assert.equal(new URL(source.url).protocol, 'https:', id);
  assert.match(source.note, /(?:§+|[Сс]\.|Статья)\s*\S*\d|Статья doi²/u, id);
}

test('Сохранены ID 130 статей и точные ссылки на источники', () => {
  const ids = articles.map(a => a.id).sort();
  assert.equal(ids.length, 130);
  assert.equal(createHash('sha256').update(ids.join('\n')).digest('hex'),
    '1084109b2d6dd777edacee4692d90e5f5878abbfdbed3dbfe35879e579b9b89e');
  for (const article of articles) checkSource(article);
  assert.throws(() => checkSource({ ...articles[0], source: undefined }));
});

test('Каждая связь уникальна, ведёт к материалу своего слоя и доступна в обе стороны', () => {
  const levels = ['A1', 'A2', 'B1', 'B2'];
  function ids(path: string) {
    const data = JSON.parse(readFileSync('content/' + path + '.json', 'utf8'));
    return (data.lessons ?? data).map((item: { id: string }) => item.id);
  }
  const targets = {
    deep: new Set(['A0', ...levels].flatMap(level => ids('deep/' + level))),
    legacy: new Set(levels.flatMap(ids)),
    academy: new Set(levels.flatMap(level => ids('academy/' + level))),
    guide: new Set(['GrammarSystemGuide']),
  };
  const seen = new Set<string>();
  for (const link of ruleLinks) {
    const { layer, targetId, ruleId } = link;
    const pair = targetId + '/' + ruleId;
    assert(!seen.has(pair), pair);
    seen.add(pair);
    assert(targets[layer].has(targetId), pair);
    assert(grammarEntry(ruleId), pair);
    assert(materialsForRule(ruleId).includes(link));
    assert(ruleIdsForMaterial(targetId).includes(ruleId));
  }
  for (const article of articles) assert(ruleIdsForMaterial(article.chapterId).includes(article.id));
  for (const id of ['G.A1.02', 'G.A1.15', 'A1.09', 'ACA.A2.07']) {
    assert(ruleIdsForMaterial(id).includes('numbers-de'));
  }
  assert.deepEqual(ruleIdsForMaterial('unknown'), []);
});
