import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

test('server API dependencies stay clear of full course content', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const config = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile);
  assert.equal(config.error, undefined);
  const {options, errors} = ts.convertCompilerOptionsFromJson(config.config.compilerOptions, root);
  assert.deepEqual(errors, []);
  const seen = new Set<string>();

  function visit(file: string, chain: string[]) {
    const name = relative(root, file).split(sep).join('/');
    const path = [...chain, name];
    assert.doesNotMatch(name, /^(?:lib\/course\/data\.ts$|content\/.*\.json$)/, path.join(' → '));
    if (seen.has(name) || name.endsWith('.json')) return;
    seen.add(name);

    function follow(specifier: string) {
      const target = ts.resolveModuleName(specifier, file, options, ts.sys).resolvedModule;
      if (target && !target.isExternalLibraryImport) visit(target.resolvedFileName, path);
      else if (specifier.startsWith('.') || specifier.startsWith('@/')) {
        assert.fail([...path, specifier].join(' → ') + ' (unresolved local import)');
      }
    }

    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function walk(node: ts.Node) {
      if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly && ts.isStringLiteral(node.moduleSpecifier)) {
        follow(node.moduleSpecifier.text);
      } else if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        follow(node.moduleSpecifier.text);
      } else if (ts.isCallExpression(node)
        && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(source) === 'require')) {
        const specifier = node.arguments[0];
        if (specifier && ts.isStringLiteralLike(specifier)) follow(specifier.text);
      }
      ts.forEachChild(node, walk);
    }
    walk(source);
  }

  const entries = ts.sys.readDirectory(join(root, 'app/api'), ['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs', '.cts', '.cjs']);
  assert.ok(entries.length);
  for (const entry of [...entries, join(root, 'lib/course/request-body.ts')]) visit(entry, []);
});
