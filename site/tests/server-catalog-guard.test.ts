import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { build } from 'vite';
import { serverCatalogGuard } from '../scripts/vite/server-catalog-guard.mjs';

test('client builds reject both grading catalog entry points while server builds can import them', async t => {
  const root = mkdtempSync(join(tmpdir(), 'romlang-catalog-guard-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const entry = join(root, 'entry.js');
  writeFileSync(join(root, 'grading-catalog.json'), '{"exercise":"answer"}');
  writeFileSync(join(root, 'server-catalog.ts'), 'export { default } from "./grading-catalog.json";');
  const options = {
    root,
    configFile: false as const,
    logLevel: 'silent' as const,
    plugins: [serverCatalogGuard()],
    build: { write: false, rollupOptions: { input: entry } },
  };

  for (const file of ['server-catalog.ts', 'grading-catalog.json']) {
    writeFileSync(entry, `import data from "./${file}"; console.log(data);`);
    await assert.rejects(build(options), /Server grading catalog must stay out of the client bundle/);
    await build({ ...options, build: { ...options.build, ssr: true } });
  }
});
