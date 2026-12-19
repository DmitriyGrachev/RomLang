import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import ts from 'typescript';
import { grammarTerms } from '../lib/course/grammar-terms.ts';

export function wordPattern(pattern) {
  const body = pattern.replaceAll('*', '[а-яё]*').replaceAll(' ', '\\s+');
  return new RegExp('(?<![\\p{L}\\p{M}])' + body + '(?![\\p{L}\\p{M}])', 'giu');
}

const rules = grammarTerms.flatMap(term => term.forbidden.map(variant =>
  ({ term, variant, pattern: wordPattern(variant) })));

function checkText(counts, field, value) {
  const text = value.normalize('NFC')
    .replace(/краткое местоимение\s*\(клитика\)/giu, '')
    .replace(/(?:вместо|не пишите|не используйте)\s+«[^»]+»/giu, '');
  for (const { term, variant, pattern } of rules) {
    const n = text.match(pattern)?.length;
    if (!n) continue;
    const key = [...field, term.id, variant].join('|');
    counts[key] = (counts[key] ?? 0) + n;
  }
}

function excluded(path, key) {
  return key === 'keywords' || key === 'quote' ||
    (key === 'wrong' && path.includes('pitfalls'));
}

function scanJson(counts, layer, id, path, value) {
  if (typeof value === 'string') {
    checkText(counts, [layer, id, path.join('.')], value);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (excluded(path, key)) continue;
      const childId = child?.id ?? (id ? undefined : child?.chapterId);
      const part = Array.isArray(value) && childId ? '[' + childId + ']' : key;
      scanJson(counts, layer, id || childId || '', [...path, part], child);
    }
  }
}

const inlineTags = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'del', 'em', 'i', 'ins', 'kbd',
  'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var',
]);

// Читаем исходники как данные. Старая копия не требует установки зависимостей.
export function scanModule(file, source, counts = {}) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const occurrences = new Map();

  function jsxField(path, tag) {
    const key = [...path, tag].join('.');
    const index = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, index);
    return [...path, tag + '[' + index + ']'];
  }

  function scanJsx(node, path, id) {
    const tag = node.openingElement?.tagName.getText(tree) ?? 'fragment';
    const field = jsxField(path, tag);
    let text = '';
    function flush() {
      if (text.trim()) checkText(counts, [file, id, field.join('.')], text);
      text = '';
    }

    // Внутри одного поля разметка не разрывает фразу. Блоки и неизвестные
    // выражения проверяем отдельно, чтобы не склеивать соседние сообщения.
    function collect(element) {
      if (ts.isJsxElement(element)) visit(element.openingElement.attributes, field, id);
      for (const child of element.children) {
        if (ts.isJsxText(child)) {
          text += child.text.replace(/&(?:nbsp|#160|#xA0);/gi, ' ');
        } else if (ts.isJsxFragment(child) ||
            (ts.isJsxElement(child) && inlineTags.has(child.openingElement.tagName.getText(tree)))) {
          collect(child);
        } else if (ts.isJsxExpression(child) && !child.expression) {
          continue; // JSX-комментарий
        } else if (ts.isJsxExpression(child) && ts.isStringLiteralLike(child.expression)) {
          text += child.expression.text;
        } else if (ts.isJsxSelfClosingElement(child) && child.tagName.getText(tree) === 'br') {
          text += ' ';
          visit(child, field, id);
        } else {
          flush();
          visit(child, field, id);
        }
      }
    }
    collect(node);
    flush();
  }

  function visit(node, path, id) {
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) return scanJsx(node, path, id);
    if (ts.isJsxSelfClosingElement(node)) {
      return visit(node.attributes, jsxField(path, node.tagName.getText(tree)), id);
    }
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(tree);
      if (node.initializer && !excluded(path, name)) visit(node.initializer, [...path, '@' + name], id);
      return;
    }
    if (ts.isFunctionLike(node) && node.name) path = [...path, node.name.getText(tree)];
    if (ts.isObjectLiteralExpression(node)) {
      const field = node.properties.find(p => ts.isPropertyAssignment(p) &&
        ['id', 'chapterId'].includes(p.name.getText(tree)) && ts.isStringLiteral(p.initializer));
      if (field) id = field.initializer.text;
    }
    if (ts.isPropertyAssignment(node)) {
      const key = node.name.getText(tree).replace(/['"]/g, '');
      if (excluded(path, key)) return;
      return visit(node.initializer, [...path, key], id);
    }
    if (ts.isArrayLiteralExpression(node)) {
      node.elements.forEach((item, i) => visit(item, [...path, String(i)], id));
      return;
    }
    if (ts.isVariableDeclaration(node)) path = [...path, node.name.getText(tree)];
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      checkText(counts, [file, id, path.join('.') || 'text'], node.text);
    }
    ts.forEachChild(node, child => visit(child, path, id));
  }
  visit(tree, [], '');
  return counts;
}

export function scanCatalog(root, read = file => readFileSync(join(root, file), 'utf8')) {
  const counts = {};
  for (const dir of ['content', 'lib/course', 'app']) {
    for (const name of readdirSync(join(root, dir), { recursive: true }).sort()) {
      const file = dir + '/' + name.replaceAll('\\', '/');
      if (dir === 'content') {
        if (!file.endsWith('.json') || file.startsWith('content/coverage/') ||
            file === 'content/course-language-index.json') continue;
        scanJson(counts, file, '', [], JSON.parse(read(file)));
      } else if (/\.tsx?$/.test(file) && file !== 'lib/course/grammar-terms.ts') {
        scanModule(file, read(file), counts);
      }
    }
  }
  return counts;
}

export function compareTerms(current, baseline) {
  if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline)) {
    throw new Error('Ожидается объект с лимитами по полям');
  }
  const added = [];
  const retained = {};
  for (const [key, n] of Object.entries(baseline)) {
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('Некорректный лимит ' + key);
    if (current[key]) retained[key] = Math.min(n, current[key]);
  }
  for (const [key, n] of Object.entries(current)) {
    if (n > (baseline[key] ?? 0)) added.push(key + ' +' + (n - (baseline[key] ?? 0)));
  }
  return { added, retained };
}

function report(root) {
  const pending = new Set(grammarTerms.filter(t => t.introducedIn));
  for (const level of ['A0', 'A1', 'A2', 'B1', 'B2']) {
    const chapters = JSON.parse(readFileSync(join(root, 'content/deep', level + '.json'), 'utf8'));
    for (const chapter of chapters) {
      const text = JSON.stringify(chapter).normalize('NFC');
      for (const term of pending) {
        if (chapter.id === term.introducedIn) pending.delete(term);
        else if ([term.ru, term.ro, ...term.aliases, ...term.forbidden].some(s => wordPattern(s).test(text))) {
          console.log(term.ru, chapter.id, 'до', term.introducedIn);
          pending.delete(term);
        }
      }
    }
  }
  const legacy = JSON.parse(readFileSync(join(root, 'content/A1.json'), 'utf8'));
  for (const lesson of legacy.lessons) {
    if (/й[-‑– ]образн/iu.test(JSON.stringify(lesson))) console.log('Й-образное начало', lesson.id);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const { values } = parseArgs({ options: {
    root: { type: 'string' }, baseline: { type: 'string' },
    init: { type: 'boolean' }, tighten: { type: 'boolean' }, report: { type: 'boolean' },
  } });
  const site = resolve(import.meta.dirname, '..');
  const root = resolve(values.root ?? site);
  const path = resolve(values.baseline ?? join(site, 'content/coverage/terms-baseline.json'));
  if (values.init && (!values.root || values.tighten)) throw new Error('--init требует --root и несовместим с --tighten');
  const current = scanCatalog(root);
  if (values.report) report(root);
  const format = counts => JSON.stringify(counts, null, 2) + '\n';
  if (values.init) {
    writeFileSync(path, format(current), { flag: 'wx' });
    console.log('Исходных расхождений по полям', Object.keys(current).length);
  } else {
    const baseline = JSON.parse(readFileSync(path, 'utf8'));
    const { added, retained } = compareTerms(current, baseline);
    for (const issue of added) console.error('ERROR ' + issue);
    if (added.length) process.exitCode = 1;
    else if (values.tighten) writeFileSync(path, format(retained));
    console.log('Полей с расхождениями', Object.keys(current).length, 'новых или выросших', added.length);
  }
}
