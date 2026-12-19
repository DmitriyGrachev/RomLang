import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import type {DeepChapter, DeepObjective, BriefScreen} from '../../../../lib/course/deep-types.ts';

const site = process.argv[2];
const load = (path: string) => import(pathToFileURL(resolve(site, path)).href);
const {buildLessonSteps, isVisibleLessonStep} = await load('lib/course/lesson-steps.ts');
const {deepChapters} = await load('lib/course/deep.ts');
const {coverageLink} = await load('lib/course/coverage-material.ts');
for (const id of process.argv.slice(3)) {
  const c = deepChapters.find((chapter: DeepChapter) => chapter.id === id);
  const coverage = Object.fromEntries(c.objectives.map((o: DeepObjective) => [o.id, coverageLink(o.id)]));
  console.log(`\n## ${c.id} · ${c.title}`);
  for (const o of c.objectives) console.log(`  ${o.id.slice(-2)}: ${o.label} [${coverage[o.id]?.section}]`);
  for (const step of buildLessonSteps(c, [], coverage)) {
    if (!isVisibleLessonStep(step)) continue;
    if (step.kind === 'theory') console.log(`[${step.section.key}] ${step.brief ? step.brief.map((s: BriefScreen) => s.title).join(' / ') : step.section.title}`);
    else console.log(`   ${step.exercise.objectiveId.slice(-2)} ${step.exercise.id.replace(c.id + '.practice.', '')} (${step.exercise.kind}) ${step.exercise.prompt.replace(/\s+/g, ' ').slice(0, 110)} → ${step.exercise.answers.slice(0, 1).join('')}`);
  }
}
