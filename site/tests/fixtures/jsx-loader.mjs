import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {load as loadDesignSystem} from './ds-jsx-loader.mjs';

const app = new URL('../../app/', import.meta.url);
const jsx = new Set([
  'screens/TodayPage.tsx',
  'screens/LessonFlow.tsx',
  'screens/lesson-article.tsx',
  'screens/PathPage.tsx',
  'screens/path-level.tsx',
  'components/StudyDiagnostic.tsx',
].map(path => new URL(path, app).href));
const css = new Set([
  'ds/tokens.css', 'screens/today.css', 'screens/lesson.css', 'screens/path.css',
].map(path => new URL(path, app).href));

// Register from an individual test file before dynamically importing its screen.
export async function resolve(specifier, context, nextResolve) {
  if (context.parentURL === new URL('components/StudyDiagnostic.tsx', app).href
    && specifier.startsWith('../../lib/course/')) {
    return nextResolve(specifier + '.ts', context);
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (css.has(url)) return {format: 'module', source: '', shortCircuit: true};
  if (!jsx.has(url)) return loadDesignSystem(url, context, nextLoad);
  const source = await readFile(new URL(url), 'utf8');
  const {outputText} = ts.transpileModule(source, {
    fileName: url,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  return {format: 'module', source: outputText, shortCircuit: true};
}
