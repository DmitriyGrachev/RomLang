// Read-only checks for authors. No generated catalogs or sibling batches needed.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const run = promisify(execFile);
const checks = [
  ['Разборы и лексика', 'scripts/validate-explanations.mjs'],
  ['Повторы и ключи', 'scripts/validate-practice.mjs'],
  ['Видимые ответы, аудирование и расписание', '--test', 'tests/exercise-visibility.test.ts',
    'tests/listening-frames.test.ts', 'tests/check-reachability.test.ts'],
];

await Promise.all(checks.map(async ([name, ...args]) => {
  const start = performance.now();
  try {
    await run(process.execPath, ['--experimental-strip-types', ...args], {
      cwd: new URL('../', import.meta.url),
      maxBuffer: 8 << 20,
    });
    console.log(`✓ ${name} (${((performance.now() - start) / 1000).toFixed(1)} с)`);
  } catch (error) {
    process.exitCode = 1;
    console.error(`✗ ${name}\n${error.stdout ?? ''}\n${error.stderr || error.message}`);
  }
}));
