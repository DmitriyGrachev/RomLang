import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { grammarEntry, grammarSections, searchGrammar } from '../lib/course/grammar-tables/catalog.ts';
import { materialsForRule, ruleIdsForMaterial, ruleLinks } from '../lib/course/grammar-tables/registry.ts';
import type { GrammarArticle } from '../lib/course/grammar-tables/types.ts';

const articles = grammarSections.flatMap(s => s.articles);

function checkSource({ source, id }: Partial<GrammarArticle>) {
  assert(source, id);
  assert(source.title.trim(), id);
  assert.equal(new URL(source.url).protocol, 'https:', id);
  assert.match(source.note, /(?:§+|[Сс]\.|Статья)\s*\S*\d|Статья (?:doi²|niciun(?:ul)?) ·/u, id);
}

test('Сохранены ID 130 статей и точные ссылки на источники', () => {
  const ids = articles.map(a => a.id).sort();
  assert.equal(ids.length, 130);
  assert.equal(createHash('sha256').update(ids.join('\n')).digest('hex'),
    '1084109b2d6dd777edacee4692d90e5f5878abbfdbed3dbfe35879e579b9b89e');
  for (const article of articles) {
    checkSource(article);
    for (const source of article.additionalSources ?? []) checkSource({ source, id: article.id });
  }
  assert.throws(() => checkSource({ ...articles[0], source: undefined }));
});

test('Прежние термины ведут к тем же статьям через поисковые слова', () => {
  const queries = {
    'клитика': ['pronouns-accusative', 'pronouns-doubling', 'pronouns-perfect', 'pronouns-relative'],
    'короткое местоимение': ['nouns-cases', 'prepositions-relative', 'pronouns-doubling', 'spelling-homophones'],
  };
  for (const [query, expected] of Object.entries(queries)) {
    const articles = searchGrammar(query).map(result => result.article);
    assert.deepEqual(articles.map(a => a.id).sort(), expected);
    assert(articles.every(a => a.keywords.includes(query)));
  }
});

function sources(id: string) {
  const article = grammarEntry(id)?.article;
  assert(article, id);
  return [article.source, ...(article.additionalSources ?? [])];
}

test('Написание и падежные формы отрицательных местоимений проверяются по DOOM³', () => {
  const [spelling] = sources('pronouns-indefinite-negative');
  assert.equal(spelling.url, 'https://doom.lingv.ro/studiu_introductiv/scriere_compuse');
  assert.match(spelling.note, /4\.1\.7.*п\. 4.*niciun.*nicio/);
  for (const id of ['pronouns-indefinite-negative', 'pronouns-indefinite-cases', 'pronouns-plural-cases']) {
    const refs = sources(id);
    const pronoun = refs.find(s => s.url === 'https://dexonline.ro/definitie/niciunul/1290089');
    assert.match(pronoun?.note ?? '', /niciunuia.*niciuneia.*niciunora/);
    const syntax = refs.filter(s => s.title.includes('Cojocaru'));
    assert(syntax.every(s => s.note.includes('только синтаксис')), id);
    const page = id === 'pronouns-indefinite-negative' ? 91 : 92;
    assert(syntax.some(s => s.url.endsWith('#page=' + page) && /3\.4\.8.*устарело/.test(s.note)), id);
  }
  const adjective = sources('pronouns-indefinite-cases').find(s => s.url.endsWith('/niciun/1258209'));
  assert.match(adjective?.note ?? '', /niciunei/);
});

test('Каждый тезис о времени, датах, порядке форм и запятых имеет точную ссылку', () => {
  const claims: [string, string, RegExp][] = [
    ['numbers-clock', 'nivel_prag.pdf#page=215', /4\.3.*la ora/],
    ['numbers-clock', '/.2/?orderBy=.2', /ora două/],
    ['numbers-dates', 'A1-A2.pdf#page=33', /3h.*pe /],
    ['numbers-dates', 'nivel_prag.pdf#page=215', /4\.3.*în /],
    ['numbers-dates', '/.2/?orderBy=.2', /doi и două/],
    ['connectors-analogy', 'romanian.pdf#page=154', /4\.2\.4\.1\.2.*ca și cum.*prezent/],
    ['connectors-analogy', 'romanian.pdf#page=156', /4\.2\.4\.2\.2.*ca și cum.*perfect/],
    ['connectors-analogy', '2016.pdf#page=84', /cu cât.*cu atât/],
    ['pronouns-dative-se', '2016.pdf#page=74', /Mi se pare/],
    ['pronouns-dative-se', 'nivel_prag.pdf#page=331', /3\.6\.1\.3\.3.*mi s-a părut/],
    ['spelling-comma-clauses', '05._Virgula', /233–236.*237.*246/],
  ];
  for (const [id, url, note] of claims) {
    assert(sources(id).some(s => s.url.endsWith(url) && note.test(s.note)), id + ' ' + url);
  }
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
