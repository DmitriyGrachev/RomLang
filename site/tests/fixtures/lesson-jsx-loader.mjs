import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const screens = new URL('../../app/screens/', import.meta.url).href;

export async function load(url, context, nextLoad) {
  if (url.endsWith('/ds/tokens.css') || url === screens + 'lesson.css') {
    return {format: 'module', source: '', shortCircuit: true};
  }
  if (!url.startsWith(screens) || !url.endsWith('.tsx')) return nextLoad(url, context);
  const source = await readFile(new URL(url), 'utf8');
  const {outputText} = ts.transpileModule(source, {
    fileName: url,
    compilerOptions: {jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022},
  });
  return {format: 'module', source: outputText, shortCircuit: true};
}
