import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const reference = new URL('../../app/screens/reference-text.tsx', import.meta.url).href;
const hub = new URL('../../app/components/PracticeHub.tsx', import.meta.url).href;

export function resolve(specifier, context, nextResolve) {
  if (context.parentURL === hub && specifier.startsWith('../../lib/course/')) {
    return nextResolve(specifier + '.ts', context);
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url !== hub && url !== reference) return nextLoad(url, context);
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
