// Общая часть двух проверок: достаёт слова из PDF-книг. На диск ничего не пишет.
import {execFileSync} from 'node:child_process';
import {existsSync, readdirSync, statSync} from 'node:fs';
import {basename, join} from 'node:path';

// pdftotext входит в Git for Windows, но в PowerShell его может не быть в PATH.
const commands = ['pdftotext', 'C:/Program Files/Git/mingw64/bin/pdftotext.exe'];

export const words = text => text.normalize('NFC').toLocaleLowerCase('ro')
  .replace(/ş/g, 'ș').replace(/ţ/g, 'ț')
  // Слово, перенесённое на новую строку, снова становится целым.
  .replace(/\u00ad\s*/g, '').replace(/-[ \t]*\r?\n\s*/g, '')
  .match(/[a-zăâîșț]+/g) ?? [];

export const filesIn = (path, extension) => statSync(path).isFile() ? [path]
  : readdirSync(path, {recursive: true}).map(name => join(path, name)).filter(name => name.endsWith(extension));

export function readBooks(folder) {
  if (!folder || !existsSync(folder)) throw new Error('Укажи папку с книгами, например ../books');
  const command = commands.find(name => {
    try {
      execFileSync(name, ['-v'], {stdio: 'ignore'});
      return true;
    } catch (error) {
      return error.code !== 'ENOENT';
    }
  });
  if (!command) throw new Error('Не найден pdftotext');
  return filesIn(folder, '.pdf')
    // Книгу 04 не открываем: это любительский скан.
    .filter(file => !basename(file).startsWith('04'))
    .map(file => ({
      name: basename(file),
      words: words(execFileSync(command, ['-layout', '-enc', 'UTF-8', file, '-'],
        {encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore']})),
    }));
}
