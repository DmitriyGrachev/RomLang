import {writeFileSync} from 'node:fs';
import {deepChapters, studyLevels} from '../lib/course/deep.ts';
import {modules} from '../lib/course/data.ts';
import {pathProjection} from './build-content-bundles.mjs';

const {chapters, sections} = pathProjection();
const lessonModule = new Map(modules.flatMap(module => module.lessons.map(({id}) => [id, module])));
const moved = chapters.filter(({level}) => level !== 'A0').flatMap(chapter => {
  const first = chapter.legacyLessonIds.map(id => lessonModule.get(id)).find(module => module?.level === chapter.level);
  return first?.id !== chapter.sectionId ? [{id: chapter.id, from: first?.id, to: chapter.sectionId}] : [];
});
const empty = sections.filter(({chapterIds}) => !chapterIds.length);
const titles = new Map(deepChapters.map(({id, title}) => [id, title]));
const lines = [
  '# Разделы маршрута A0–B2',
  '',
  'Сгенерировано командой `node --experimental-strip-types scripts/audit-path-sections.mjs` из `site/`.',
  '',
  'Основной раздел определяется числом привязок к урокам того же уровня. При равенстве выбирается более ранний модуль. Главы A0 сгруппированы по направлению.',
  '',
];
for (const level of studyLevels) {
  lines.push(`## ${level}`, '', '| Раздел | Главы | Проверка | Ситуации |', '| --- | --- | --- | --- |');
  for (const {id, title, chapterIds, checkpointId, situationIds} of sections.filter(section => section.level === level)) {
    const chapterList = chapterIds.map(id => `${id} ${titles.get(id).replaceAll('|', '\\|')}`).join('<br>');
    lines.push(`| ${id} · ${title.replaceAll('|', '\\|')} | ${chapterList || '—'} | ${checkpointId ?? '—'} | ${situationIds.join(', ') || '—'} |`);
  }
  lines.push('');
}
lines.push(`## Главы, изменившие раздел (${moved.length})`, '',
  '| Глава | По первой ссылке | По числу ссылок и порядку модулей |', '| --- | --- | --- |');
for (const {id, from, to} of moved) lines.push(`| ${id} | ${from ?? '—'} | ${to} |`);
lines.push('', `## Разделы без глав (${empty.length})`, '', ...empty.map(({id, title}) => `- ${id} · ${title}`), '');
writeFileSync(new URL('../docs/audits/2026-11-30-path-sections.md', import.meta.url), lines.join('\n'));
