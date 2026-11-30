import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { load as loadDesignSystem } from './ds-jsx-loader.mjs';

const todayPage = new URL('../../app/screens/TodayPage.tsx', import.meta.url).href;
const styles = new Set([
  new URL('../../app/screens/today.css', import.meta.url).href,
  new URL('../../app/ds/tokens.css', import.meta.url).href,
]);

export async function load(url, context, nextLoad) {
  if (styles.has(url)) return { format: 'module', source: '', shortCircuit: true };
  if (url !== todayPage) return loadDesignSystem(url, context, nextLoad);

  const { outputText } = ts.transpileModule(await readFile(new URL(url), 'utf8'), {
    fileName: 'TodayPage.tsx',
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return { format: 'module', source: outputText, shortCircuit: true };
}
