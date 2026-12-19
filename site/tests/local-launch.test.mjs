import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { startLocalWrangler } from '../scripts/local-wrangler.mjs';

for (const [port, stateDir] of [['5173', '.wrangler/state'], ['5174', '.wrangler/sandbox']]) {
  test(`local launcher on ${port} disables remote hotkeys and interactive login`, () => {
    const projectRoot = resolve('example course');
    const host = '127.0.0.1';
    const capture = (command, args, options) => ({ command, args, options });
    const { command, args, options } = startLocalWrangler({ projectRoot, host, port, stateDir }, capture);
    assert.equal(command, process.execPath);
    assert.equal(options.cwd, projectRoot);
    assert.deepEqual(options.stdio, ['ignore', 'inherit', 'inherit']);
    assert.equal(args[1], 'dev');
    assert.ok(args.includes('--local'));
    assert.ok(args.includes('--no-show-interactive-dev-session'));
    assert.ok(!args.includes('--remote') && !args.includes('--tunnel'));
    for (const [flag, expected] of [['--config', 'wrangler.local.json'], ['--persist-to', stateDir],
      ['--ip', host], ['--port', port]]) {
      assert.equal(args[args.indexOf(flag) + 1], expected);
    }
  });
}
