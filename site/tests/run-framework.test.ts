import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

test('dev regenerates the index from edited nested content without restarting', { timeout: 20000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'romlang-run-framework-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all(['scripts', 'content/deep', 'node_modules/vinext/dist'].map(path =>
    mkdir(join(root, path), { recursive: true })));
  for (const file of ['run-framework.mjs', 'execution-profile.mjs']) {
    await copyFile(new URL(`../scripts/${file}`, import.meta.url), join(root, 'scripts', file));
  }
  await writeFile(join(root, 'node_modules/vinext/dist/cli.js'), `
    require('node:fs').writeFileSync('ready', 'yes');
    setInterval(() => {}, 1000);
  `);
  await writeFile(join(root, 'scripts/build-content-bundles.mjs'), `
    import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
    import { join } from 'node:path';
    const contents = readFileSync('content/deep/chapter.json', 'utf8');
    export function buildContentBundles(out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'index.json'), contents);
      return { contentHash: 'fixture', bundlePaths: {} };
    }
    // '--grading-only' (server catalog) is a no-op in this fixture.
    if (process.argv[2] === '--out') buildContentBundles(process.argv[3]);
  `);
  const chapter = join(root, 'content/deep/chapter.json');
  await writeFile(chapter, '"before"');
  const runner = spawn(process.execPath, ['scripts/run-framework.mjs', 'dev'], {
    cwd: root, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
  });
  let stderr = '';
  runner.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
  const closed = once(runner, 'close');
  try {
    const index = join(root, 'public/content/index.json');
    async function waitFor(path: string, expected: string) {
      for (let attempt = 0; attempt < 100 && runner.exitCode === null; attempt++) {
        if (await readFile(path, 'utf8').catch(() => undefined) === expected) return;
        await delay(50);
      }
      assert.fail(`Expected ${path} to contain ${expected}. ${stderr}`);
    }
    await waitFor(join(root, 'ready'), 'yes');
    assert.equal(await readFile(index, 'utf8'), '"before"');
    await writeFile(chapter, '"after"');
    await waitFor(index, '"after"');
    assert.equal(runner.exitCode, null);
  } finally {
    runner.kill();
    await closed;
  }
});
