import { spawn } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSnapshot, isPortOpen } from './local-backup.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let host = '127.0.0.1';
let port = '5173';
// --sandbox: a separate, disposable state for checks (site/.wrangler/sandbox), never the real progress.
let sandbox = false;
const args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 1) {
  const argument = args[index];
  if (argument === '--port') port = args[++index];
  else if (argument === '--host' || argument === '--hostname') host = args[++index];
  else if (argument === '--sandbox') sandbox = true;
  else if (argument === '--strictPort') { /* Wrangler always fails on a port conflict. */ }
  else throw new Error(`Unknown local launch argument: ${argument}`);
}
if (!/^\d+$/.test(port ?? '') || Number(port) < 1 || Number(port) > 65535) {
  throw new Error('Port must be an integer from 1 to 65535.');
}
if (!['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(host)) {
  throw new Error('Unsupported local listen address.');
}
if (!existsSync(resolve(projectRoot, 'dist/server/index.js')) || !existsSync(resolve(projectRoot, 'dist/client'))) {
  console.error('Build missing. Run npm run build in the site folder, then start again.');
  process.exit(1);
}

// Copy the SQLite state before wrangler opens it. A failed copy must not block studying.
// If the port is already taken, a server may be writing the state now: skip the copy rather than
// snapshot live SQLite files (wrangler will report the port conflict itself).
const stateDir = sandbox ? '.wrangler/sandbox' : '.wrangler/state';

if (sandbox) {
  console.log('Песочница: отдельная база site/.wrangler/sandbox, настоящий прогресс не затрагивается.');
} else if (await isPortOpen(Number(port))) {
  console.warn(`Внимание: порт ${port} уже занят — копия прогресса пропущена.`);
} else try {
  const snapshot = createSnapshot(resolve(projectRoot, '.wrangler/state'), resolve(projectRoot, 'backups'));
  if (snapshot.skipped) console.log('Копия прогресса пропущена: папки .wrangler/state ещё нет.');
  else console.log(`Копия прогресса: backups/${snapshot.name} (хранится последних 10).`);
} catch (error) {
  console.warn(`Внимание: не удалось сделать копию прогресса (${error.message}). Запускаю без неё.`);
}

// Keep Wrangler's module discovery inside the built output, away from source
// and node_modules. Preserve the original split production Worker modules.
copyFileSync(resolve(projectRoot, 'local/worker.mjs'), resolve(projectRoot, 'dist/server/local-worker.mjs'));
console.log(`RomLang local: http://127.0.0.1:${port}/`);
console.log(`Progress is stored in site/${stateDir}. Keep this terminal open; press Ctrl+C to stop.`);
const child = spawn(process.execPath, [
  resolve(projectRoot, 'node_modules/wrangler/bin/wrangler.js'),
  'dev', '--config', 'wrangler.local.json', '--local',
  '--persist-to', stateDir, '--ip', host, '--port', port,
  '--inspector-port', '0',
], { cwd: projectRoot, env: process.env, stdio: 'inherit' });

child.on('error', error => {
  console.error(`Unable to start RomLang: ${error.message}`);
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal === 'SIGINT' || signal === 'SIGTERM' ? 0 : 1);
});
