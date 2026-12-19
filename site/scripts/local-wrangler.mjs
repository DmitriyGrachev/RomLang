import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

export function startLocalWrangler({ projectRoot, stateDir, host, port }, launch = spawn) {
  // In Wrangler 4.92, --local sets the initial mode but the L hotkey can
  // still switch to remote development. Keep the study launcher local.
  return launch(process.execPath, [
    resolve(projectRoot, 'node_modules/wrangler/bin/wrangler.js'),
    'dev', '--config', 'wrangler.local.json', '--local',
    '--no-show-interactive-dev-session',
    '--persist-to', stateDir, '--ip', host, '--port', port,
    '--inspector-port', '0',
  ], {
    cwd: projectRoot,
    // Interactive OAuth also checks stdin.isTTY. Keep logs and Ctrl+C.
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}
