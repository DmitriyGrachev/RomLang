// Запуск из site/ после любой правки текстов главы, если ID и порядок шагов урока не изменились:
//   node --experimental-strip-types docs/audits/2026-12-19-simple-theory/tools/update-draft-keys.mts G.A1.06 G.A1.10
// Без ID обрабатывает все главы A1. Меняет в learner-draft-keys.ts только текущий отпечаток главы.
// Прежний ключ черновика (последние два значения) остаётся, поэтому начатые уроки продолжаются с того же места.
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const site = (path: string) => pathToFileURL(resolve(path)).href;
const {buildContentBundles} = await import(site('scripts/build-content-bundles.mjs'));
const {loadChapter} = await import(site('lib/course/content-client.ts'));

const directory = mkdtempSync(join(tmpdir(), 'romlang-keys-'));
try {
  buildContentBundles(directory);
  globalThis.fetch = (async (path: string) =>
    new Response(await readFile(join(directory, decodeURI(String(path).slice('/content/'.length)))))) as typeof fetch;
  const file = 'lib/course/learner-draft-keys.ts';
  let text = readFileSync(file, 'utf8');
  const ids = process.argv.slice(2);
  if (!ids.length) ids.push(...JSON.parse(readFileSync('content/deep/A1.json', 'utf8')).map((chapter: {id: string}) => chapter.id));
  for (const id of ids) {
    // Как в lessonStorageKey: показ заданий (presentation) в отпечаток не входит.
    const identity: {presentation?: unknown} = {...await loadChapter(id)};
    delete identity.presentation;
    const content = JSON.stringify(identity);
    let hash = 2166136261;
    for (let i = 0; i < content.length; i++) hash = Math.imul(hash ^ content.charCodeAt(i), 16777619);
    const next = `['${(hash >>> 0).toString(16)}', ${content.length}, `;
    const line = new RegExp(`(\\['${id.replaceAll('.', '\\.')}', )\\['[0-9a-f]+', \\d+, (?='[0-9a-f]+', \\d+\\]\\])`);
    if (!line.test(text)) throw Error(id + ': нет записи в learnerDraftKeys, добавь её вручную');
    text = text.replace(line, (_, start) => start + next);
    console.log(id, next);
  }
  writeFileSync(file, text);
} finally {
  rmSync(directory, {recursive: true, force: true});
}
