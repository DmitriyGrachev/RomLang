import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {load as loadDesignSystem} from './ds-jsx-loader.mjs';

const app = new URL('../../app/', import.meta.url);
const site = new URL('../../', import.meta.url);
const jsx = new Set([
  'screens/TodayPage.tsx',
  'screens/today/QuickReview.tsx',
  'screens/CheckFlow.tsx',
  'screens/DiagnosticPage.tsx',
  'screens/today/Constellation.tsx',
  'screens/today/MissionCard.tsx',
  'screens/today/WordChips.tsx',
  'screens/ReviewPage.tsx',
  'screens/LessonFlow.tsx',
  'screens/lesson-route.tsx',
  'screens/lesson-article.tsx',
  'screens/lesson-reading.tsx',
  'screens/reference-text.tsx',
  'screens/lesson-audio.tsx',
  'components/AudioRecorder.tsx',
  'screens/lesson-help.tsx',
  'screens/explain-checklist.tsx',
  'components/TheoryVisualFigure.tsx',
  'components/ArticleCheck.tsx',
  'components/AnswerDetail.tsx',
  'screens/PathPage.tsx',
  'screens/ProgressPage.tsx',
  'screens/BackupPanel.tsx',
  'screens/path-level.tsx',
  'components/StudyDiagnostic.tsx',
].map(path => new URL(path, app).href));
const css = new Set([
  'screens/today/plan.css', 'screens/check-flow.css', 'screens/diagnostic.css', 'screens/lesson-audio.css',
  'ds/tokens.css', 'screens/today.css', 'screens/today/mission.css', 'screens/lesson.css', 'screens/path.css', 'screens/path-route.css',
  'screens/progress.css', 'screens/review.css', 'screens/lesson-reading.css',
].map(path => new URL(path, app).href));

let lessonInteractions = false;
let sayButtonInteractions = false;
let examInteractions = false;
let progressInteractions = false;
let cardsInteractions = false;
export function initialize(data) {
  lessonInteractions = data?.lessonInteractions === true;
  sayButtonInteractions = data?.sayButtonInteractions === true;
  examInteractions = data?.examInteractions === true;
  progressInteractions = data?.progressInteractions === true;
  cardsInteractions = data?.cardsInteractions === true;
}

// Register from an individual test file before dynamically importing its screen.
export function resolve(specifier, context, nextResolve) {
  const parent = context.parentURL;
  if (sayButtonInteractions && parent === new URL('ds/SayButton.tsx', app).href && specifier === 'react') {
    return nextResolve(new URL('lesson-hook-harness.mjs', import.meta.url).href, context);
  }
  if (examInteractions && parent === new URL('components/ExamLab.tsx', app).href && specifier === 'react') {
    return nextResolve(new URL('lesson-hook-harness.mjs', import.meta.url).href, context);
  }
  if (cardsInteractions && parent === new URL('components/CardsView.tsx', app).href) {
    if (specifier === 'react') return nextResolve(new URL('lesson-hook-harness.mjs', import.meta.url).href, context);
    if (specifier === './useGlossary') return nextResolve('data:text/javascript,export const useGlossary = () => null;', context);
  }
  if (progressInteractions && specifier === 'react' && parent === new URL('screens/ProgressPage.tsx', app).href) {
    return nextResolve(new URL('lesson-hook-harness.mjs', import.meta.url).href, context);
  }
  if (lessonInteractions && parent?.startsWith(site.href)) {
    if (specifier === 'react' && ['screens/CheckFlow.tsx', 'screens/ReferencePage.tsx', 'screens/GrammarTablesPage.tsx', 'screens/LessonFlow.tsx', 'shell/AppShell.tsx', 'components/DeepCourse.tsx', 'components/LearningSession.tsx', 'components/TextbookChapter.tsx', 'components/SavedStudyAnswer.tsx',
      'screens/DictionaryPage.tsx', 'screens/ReviewPage.tsx', 'components/StudyStudio.tsx',
      'components/useRoundReceipts.ts', 'ds/LessonShell.tsx', 'ds/useModal.ts']
      .some(path => parent === new URL(path, app).href)) {
      return nextResolve(new URL('lesson-hook-harness.mjs', import.meta.url).href, context);
    }
    if (specifier.startsWith('.') || specifier.startsWith('@/')) {
      const candidate = specifier.startsWith('@/') ? new URL(specifier.slice(2), site) : new URL(specifier, parent);
      for (const extension of ['.ts', '.tsx']) {
        const file = new URL(candidate.href + extension);
        if (existsSync(file)) return nextResolve(file.href, context);
      }
    }
  }
  // StudyDiagnostic imports course modules without their extension.
  if (parent === new URL('components/StudyDiagnostic.tsx', app).href && specifier.startsWith('../../lib/course/')) {
    return nextResolve(specifier + '.ts', context);
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (css.has(url) || (lessonInteractions && url.startsWith(app.href) && url.endsWith('.css'))) {
    return {format: 'module', source: '', shortCircuit: true};
  }
  if (!jsx.has(url) && !(lessonInteractions && url.startsWith(app.href) && url.endsWith('.tsx'))) {
    return loadDesignSystem(url, context, nextLoad);
  }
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
