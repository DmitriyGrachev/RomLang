// Run from site/ after npm run build. This measures static dependencies, not a network trace.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { grammarSections, searchGrammar } from '../../../lib/course/grammar-tables/catalog.ts';

const dir = 'dist/client/';
const manifest = JSON.parse(readFileSync(dir + '.vite/manifest.json', 'utf8'));
const keys = Object.keys(manifest);
const reference = 'app/screens/ReferencePage.tsx';
const grammar = 'app/screens/GrammarTablesPage.tsx';
const roots = keys.filter(key => manifest[key].isEntry || key === 'app/components/CourseApp.tsx');

function files(entries) {
  const paths = new Set();
  function visit(key) {
    const item = manifest[key];
    assert(item, key);
    if (paths.has(item.file)) return;
    paths.add(item.file);
    for (const style of item.css ?? []) paths.add(style);
    for (const dependency of item.imports ?? []) visit(dependency);
  }
  entries.forEach(visit);
  return [...paths];
}

function sizes(paths) {
  let raw = 0;
  let gzip = 0;
  for (const file of paths) {
    const bytes = readFileSync(dir + file);
    raw += bytes.length;
    gzip += gzipSync(bytes).length;
  }
  return { files: paths.length, raw, gzip };
}

const start = files(roots);
const home = files([reference]).filter(file => !start.includes(file));
const extra = files([grammar]).filter(file => !start.includes(file) && !home.includes(file));
assert(manifest[grammar].isDynamicEntry);
assert(extra.includes(manifest[grammar].file));
const articles = grammarSections.flatMap(group => group.articles);
const tables = articles.flatMap(article => article.tables);
const source = extra.filter(file => file.endsWith('.js')).map(file => readFileSync(dir + file, 'utf8')).join('\n');
for (const article of articles) {
  assert(source.includes(article.id), article.id);
  assert(searchGrammar(article.title).some(entry => entry.article === article), article.id);
}

console.log({
  articles: articles.length,
  tables: tables.length,
  rows: tables.flatMap(table => table.rows).length,
  chapters: new Set(articles.map(article => article.chapterId)).size,
  entry: sizes(start),
  reference: sizes(home),
  grammar: sizes(extra),
  total: sizes(files(keys).filter(file => /\.(css|js)$/.test(file))),
});
