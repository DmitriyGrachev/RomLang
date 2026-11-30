import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { load as loadDesignSystem } from './ds-jsx-loader.mjs';

const screen = new URL('../../app/screens/', import.meta.url).href;

export async function load(url, context, nextLoad) {
  if (url === screen + 'path.css') return { format: 'module', source: '', shortCircuit: true };
  if (url !== screen + 'PathPage.tsx' && url !== screen + 'path-level.tsx') {
    return loadDesignSystem(url, context, nextLoad);
  }
  const source = await readFile(new URL(url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: url,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  return { format: 'module', source: outputText, shortCircuit: true };
}
