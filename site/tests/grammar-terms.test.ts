import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { grammarTerms } from '../lib/course/grammar-terms.ts';
import { compareTerms, scanModule, wordPattern } from '../scripts/validate-terms.mjs';

test('Словарь R9 и границы слов', () => {
  assert.equal(new Set(grammarTerms.map(t => t.id)).size, 233);
  assert.equal(new Set(grammarTerms.map(t => t.ru)).size, 233);
  assert(grammarTerms.every(t => t.ro.trim()));
  assert.match(grammarTerms.find(t => t.ru === 'краткое местоимение')!.definition!, /Клитика/);
  assert(!wordPattern('определённый').test('неопределённый'));
  assert(!wordPattern('генитив*').test('Șгенитив'));
  assert(wordPattern('датив*').test('Ион (ДАТИВОМ)'));
  assert(wordPattern('Ștefan').test('Ștefan'));
  assert.deepEqual(compareTerms({ a: 2, b: 3, c: 1 }, { a: 3, b: 1, d: 1 }).retained, { a: 2, b: 1 });
});

const scanJsx = (source: string) => scanModule('app/Terms.tsx', source);

test('Вложенная разметка JSX не скрывает термин и не удваивает число нарушений', () => {
  const plain = scanJsx('<p>Сложное прошедшее</p>');
  assert.deepEqual(Object.values(plain), [1]);
  for (const source of [
    '<p>Сложное <b>прошедшее</b></p>',
    '<p><span>Сложное</span>{" "}<><em>про<strong>шедшее</strong></em></></p>',
    '<p>Сложное&nbsp;{/* пояснение */}<i>прошедшее</i></p>',
  ]) {
    const current = scanJsx(source);
    assert.deepEqual(current, plain);
    assert.match(compareTerms(current, {}).added[0], /term-128.*\+1$/);
  }
  assert.deepEqual(scanJsx('<><p>Сложное</p><p>прошедшее</p></>'), {});
  assert.deepEqual(scanJsx('<p>Краткое местоимение (<b>клитика</b>)</p>'), {});
});

test('Лимит JSX привязан к компоненту и полю внутри файла', () => {
  const before = scanJsx('function A(){return <p>Генитив</p>} function B(){return <h1/>}');
  for (const source of [
    'function A(){return <p/>} function B(){return <h1>Генитив</h1>}',
    'function B(){return <p>Генитив</p>}',
    'function A(){return <h1>Генитив</h1>}',
    'function A(){return <p title="Генитив"/>}',
  ]) {
    const { added, retained } = compareTerms(scanJsx(source), before);
    assert.equal(added.length, 1, source);
    assert.match(added[0], /term-066.*\+1$/);
    assert.deepEqual(retained, {});
  }
  const first = scanJsx('const A = () => <><p>Генитив</p><p>Текст</p></>');
  const second = scanJsx('const A = () => <><p>Текст</p><p>Генитив</p></>');
  assert.equal(compareTerms(second, first).added.length, 1);
});

test('У соседних самозакрывающихся элементов независимые лимиты aria-label', () => {
  for (const tag of ['input', 'br', 'Field']) {
    const scan = (first: string, second: string) => scanJsx(
      `function A(){return <><${tag} aria-label="${first}"/><${tag} aria-label="${second}"/></>}`,
    );
    const before = scan('Генитив', 'Цена');
    const after = scan('Цена', 'Генитив');
    const { added, retained } = compareTerms(after, before);
    assert.equal(added.length, 1, tag);
    assert.ok(added[0].includes(`A.fragment[1].${tag}[2].@aria-label|term-066|`), added[0]);
    assert.deepEqual(retained, {});
    assert.deepEqual(Object.values(scan('Генитив', 'Генитив')), [1, 1]);
  }
  assert.deepEqual(scanJsx('<p>Сложное<br/>прошедшее</p>'), scanJsx('<p>Сложное прошедшее</p>'));
});

test('Испорченная копия главы, перенос, новые материалы и ужесточение', t => {
  const root = mkdtempSync(join(tmpdir(), 'romlang-terms-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['content/deep', 'app', 'lib/course']) mkdirSync(join(root, dir), { recursive: true });
  const baseline = join(root, 'limits.json');
  function run(expected: number, ...args: string[]) {
    const result = spawnSync(process.execPath, [
      '--experimental-strip-types', 'scripts/validate-terms.mjs', '--root', root, '--baseline', baseline, ...args,
    ], { encoding: 'utf8' });
    assert.equal(result.status, expected, result.stdout + result.stderr);
    if (expected) assert.match(result.stderr, /ERROR .*term-/);
  }
  const [chapter] = JSON.parse(readFileSync('content/deep/A1.json', 'utf8'));
  const save = () => writeFileSync(join(root, 'content/deep/A1.json'), JSON.stringify([chapter]));
  chapter.summary = 'Генитив, генитив';
  save();
  run(0, '--init');
  const before = readFileSync(baseline, 'utf8');
  chapter.summary += ' и генитив';
  save();
  run(1, '--tighten');
  assert.equal(readFileSync(baseline, 'utf8'), before);
  chapter.summary = 'Генитив';
  const id = chapter.id;
  chapter.id = 'G.A1.25';
  save();
  run(1);
  chapter.id = id;
  save();
  run(0, '--tighten');
  assert.notEqual(readFileSync(baseline, 'utf8'), before);
  const map = join(root, 'lib/course/romanian-map.ts');
  writeFileSync(map, "export const romanianMap = [{ chapterId: 'G.A1.26', body: ['Сложного прошедшего'] }];");
  run(1);
  writeFileSync(map, "export const romanianMap = [{ body: ['Perfect compus', 'Prezumtiv'], keywords: ['генитив'] }];");
  writeFileSync(join(root, 'content/new.json'), JSON.stringify({
    quote: 'датив', pitfalls: [{ wrong: 'клитика' }], rule: 'Краткое местоимение (клитика)',
  }));
  run(0);
  writeFileSync(join(root, 'app/New.tsx'), 'export const page = <p>Presumtiv</p>');
  run(1);
});
