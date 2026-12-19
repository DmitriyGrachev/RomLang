import {courseSpeech} from './audio-manifest.ts';

// Пропускаем русские пояснения и отдельные окончания. «el/ea» читаем как перечисление.
export function tableRowSpeech(row: readonly string[]) {
  const spoken = row.map(cell => cell.split(' · ')[0].trim())
    .filter(cell => /^\p{Script=Latin}/u.test(cell) && !/\p{Script=Cyrillic}/u.test(cell))
    .map(cell => cell.replace(/(?<=\p{L})\s*\/\s*(?=\p{L})/gu, ', '));
  return courseSpeech(spoken.join(', '));
}
