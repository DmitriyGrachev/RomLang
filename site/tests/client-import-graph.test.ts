import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const compilerOptions: ts.CompilerOptions = {
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  paths: {'@/*': [resolve(root, '*')]},
};

function runtimeImports(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const imports: string[] = [];
  function visit(node: ts.Node) {
    let specifier: ts.Node | undefined;
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      const bindings = node.importClause?.namedBindings;
      if (node.importClause?.name || !bindings || !ts.isNamedImports(bindings)
        || !bindings.elements.length || bindings.elements.some(element => !element.isTypeOnly)) {
        specifier = node.moduleSpecifier;
      }
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      const clause = node.exportClause;
      if (!clause || !ts.isNamedExports(clause) || !clause.elements.length
        || clause.elements.some(element => !element.isTypeOnly)) {
        specifier = node.moduleSpecifier;
      }
    } else if (ts.isImportEqualsDeclaration(node) && !node.isTypeOnly && ts.isExternalModuleReference(node.moduleReference)) {
      specifier = node.moduleReference.expression;
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
      || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) {
      specifier = node.arguments[0];
      assert(specifier && ts.isStringLiteralLike(specifier), `${file} has a non-literal module import`);
    }
    // import.meta.glob pulls files into the client bundle without an import statement; never allow it here.
    if (ts.isPropertyAccessExpression(node) && ts.isMetaProperty(node.expression) && node.name.text === 'glob') {
      assert.fail(`${file} uses import.meta.glob, which the import walk cannot follow`);
    }
    if (specifier && ts.isStringLiteralLike(specifier)) imports.push(specifier.text);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return imports;
}

function assertCatalogFree(entries: readonly string[]) {
  const visited = new Set<string>();
  function visit(file: string, chain: string[]) {
    const path = relative(root, file).replaceAll('\\', '/');
    const ancestry = [...chain, path];
    assert(!/^lib\/course\/data\.[cm]?[jt]s$|^content\/.*\.json$|(?:^|\/)server-catalog(?:[./]|$)/.test(path),
      ancestry.join(' → '));
    if (visited.has(file) || !/\.[cm]?[jt]sx?$/.test(file)) return;
    visited.add(file);
    for (const specifier of runtimeImports(file)) {
      if (!specifier.startsWith('.') && !specifier.startsWith('@/') && !specifier.startsWith('/')) continue;
      const local = specifier.startsWith('/') ? '@' + specifier : specifier;
      const resolved = ts.resolveModuleName(local, file, compilerOptions, ts.sys).resolvedModule;
      if (resolved) visit(resolved.resolvedFileName, ancestry);
      else if (specifier.endsWith('.css')) continue;
      else assert.fail(`Unresolved local import: ${ancestry.join(' → ')} → ${specifier}`);
    }
  }
  for (const entry of entries) visit(resolve(root, entry), []);
}

test('screen foundations reach no course JSON, data.ts or server catalog at runtime', () => {
  assertCatalogFree([
    'active-study-session', 'content-client', 'daily-event', 'daily-study', 'deep-progress',
    'next-action', 'practice-draft', 'review-queue', 'study-navigation', 'study-session-core',
  ].map(name => `lib/course/${name}.ts`));
});

test('the Path screen and view data have catalog-free runtime imports', () => {
  assertCatalogFree([
    'app/screens/PathPage.tsx',
    ...readdirSync(resolve(root, 'app/screens')).filter(name => /^path-.*\.tsx$/.test(name))
      .map(name => `app/screens/${name}`),
    ...readdirSync(resolve(root, 'lib/course/view-data')).filter(name => /^path.*\.ts$/.test(name))
      .map(name => `lib/course/view-data/${name}`),
  ]);
});

test('LessonFlow and its lesson modules reach no course JSON at runtime', () => {
  const entries = readdirSync(resolve(root, 'app/screens')).filter(name => /^lesson-.*\.tsx$/.test(name));
  assertCatalogFree([
    'lib/course/glossary-match.ts', 'lib/course/lesson-steps.ts', 'app/screens/LessonFlow.tsx',
    ...entries.map(name => `app/screens/${name}`),
  ]);
});

test('the import walk reports the route to a prohibited dependency', () => {
  assert.throws(() => assertCatalogFree(['lib/course/deep-engine.ts']),
    /deep-engine\.ts → lib\/course\/coverage-material\.ts → content\/coverage\/.*\.json/);
});

test('Today imports no course JSON, data.ts or server catalog at runtime', () => {
  assertCatalogFree([
    'app/screens/TodayPage.tsx',
    'lib/course/view-data/today.ts',
    'lib/course/view-data/today-content.ts',
  ]);
});

test('Dictionary screen and view data have catalog-free runtime imports', () => {
  assertCatalogFree(['app/screens/DictionaryPage.tsx', 'lib/course/view-data/dictionary.ts']);
});

test('import.meta.glob in a guarded module is rejected', () => {
  assert.throws(() => assertCatalogFree(['tests/fixtures/glob-import-probe.ts']), /import\.meta\.glob/);
});

test('Progress screen and view data have catalog-free runtime imports', () => {
  assertCatalogFree(['app/screens/ProgressPage.tsx', 'lib/course/view-data/progress.ts']);
});

test('Reference and its view data have catalog-free runtime imports', () => {
  assertCatalogFree(['app/screens/ReferencePage.tsx', 'app/screens/GrammarTablesPage.tsx', 'lib/course/view-data/reference.ts']);
});

test('Review imports no course JSON, data.ts or server catalog at runtime', () => {
  assertCatalogFree(['app/screens/ReviewPage.tsx', 'app/components/useReviewCount.ts', 'lib/course/view-data/review.ts']);
});
