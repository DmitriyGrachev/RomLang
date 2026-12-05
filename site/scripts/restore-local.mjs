import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPortOpen, listSnapshots, restoreSnapshot } from './local-backup.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stateDir = resolve(projectRoot, '.wrangler/state');
const backupsDir = resolve(projectRoot, 'backups');
const args = process.argv.slice(2);
const portIndex = args.indexOf('--port');
const port = portIndex === -1 ? 5173 : Number(args[portIndex + 1]);
if (portIndex !== -1) args.splice(portIndex, 2);
const name = args[0];

if (!name) {
  console.error('Использование: npm run local:restore -- <имя-папки-копии>');
  const names = listSnapshots(backupsDir);
  console.error(names.length ? `Доступные копии:\n  ${names.join('\n  ')}` : 'Копий в site/backups пока нет.');
  process.exit(1);
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Порт должен быть числом от 1 до 65535.');
  process.exit(1);
}
if (await isPortOpen(port)) {
  console.error(`Порт ${port} занят: похоже, RomLang запущен. Остановите сервер (Ctrl+C) и повторите.`);
  process.exit(1);
}
try {
  const { restored, savedAs } = restoreSnapshot(stateDir, backupsDir, name);
  console.log(`Восстановлено из backups/${restored}.`);
  if (savedAs) console.log(`Прежнее состояние сохранено в backups/${savedAs}.`);
} catch (error) {
  console.error(`Не удалось восстановить: ${error.message}`);
  process.exit(1);
}
