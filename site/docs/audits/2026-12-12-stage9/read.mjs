import {execFileSync} from 'node:child_process';
import {deepChapters} from '../../../lib/course/deep.ts';
import {publishedCoverage} from '../../../lib/course/coverage-material.ts';
import {buildLessonSteps, theoryScreens} from '../../../lib/course/lesson-steps.ts';

const [level, from, to = from, commit] = process.argv.slice(2);
if (!/^(A[012]|B[12])$/.test(level) || !Number(from) || !(Number(to) >= Number(from))) throw Error('level from [to] [commit]');
if (commit && !/^[0-9a-f]{7,40}$/.test(commit)) throw Error('expected a commit ID');
const snapshot = commit && JSON.parse(execFileSync('git', ['show', commit + ':site/content/deep/' + level + '.json'],
  {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024}));
for (let n = Number(from); n <= Number(to); n++) {
  const id = 'G.' + level + '.' + String(n).padStart(2, '0');
  const chapter = deepChapters.find(c => c.id === id);
  if (!chapter) throw Error(id);
  const old = snapshot && (snapshot.chapters ?? snapshot).find(c => c.id === id);
  if (commit && !old) throw Error(id);
  const view = old ? {...chapter, sections: old.sections, forms: old.forms} : chapter;
  console.log('\n#', id, view.title);
  for (const step of buildLessonSteps(view, [], publishedCoverage)) {
    if (step.kind === 'practice') {
      const e = step.exercise;
      console.log(e.id.slice(id.length + 1), e.prompt, e.context ?? '', '→', e.answers[0] ?? 'самопроверка');
      continue;
    }
    for (const screen of theoryScreens(step)) {
      console.log('##', step.section.key, ...screen.paragraphs);
      for (const {form, cells} of screen.rows) console.log(form.headers.join('/'), cells.join('/'));
      for (const e of screen.examples) console.log(e.ro, '—', e.ru);
    }
  }
}
