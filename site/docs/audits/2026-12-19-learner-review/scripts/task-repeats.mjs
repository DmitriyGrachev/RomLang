// Read-only: near-duplicate task templates and "answer already on screen" gaps.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
const level = process.argv[3] ?? 'A0';
const chapters = JSON.parse(readFileSync(join(root, `${level}.json`), 'utf8'));

// Mask Romanian fragments, quotes, digits and names so only the Russian task frame remains.
function frame(prompt) {
  return String(prompt)
    .replace(/[«"][^»"]*[»"]/gu, 'Q')
    .replace(/[\p{Script=Latin}][\p{Script=Latin}\p{M}'’-]*/gu, 'R')
    .replace(/\d+/g, 'N')
    .replace(/(R[\s,.!?;:]*)+/gu, 'R ')
    .replace(/[А-ЯЁ][а-яё]+(?=\s|$)/gu, match => match.length > 2 ? match.toLowerCase() : match)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70);
}

let totalGap = 0;
let copyGap = 0;
const copyExamples = [];
for (const chapter of chapters) {
  const visible = [
    ...chapter.sections.flatMap(section => section.body),
    ...chapter.examples.map(example => `${example.ro} ${example.ru}`),
    ...chapter.vocabulary.map(entry => entry.ro),
  ].join(' \n ').toLowerCase();
  const frames = new Map();
  for (const exercise of chapter.exercises) {
    const key = frame(exercise.prompt);
    frames.set(key, [...(frames.get(key) ?? []), exercise.id.replace(chapter.id + '.', '')]);
    if (exercise.kind === 'gap' && exercise.answers?.[0]) {
      totalGap += 1;
      // Rebuild the gapped Romanian token (e.g. «m___r» + «ă» → «măr»).
      const gapped = String(exercise.prompt).match(/[\p{Script=Latin}]*_{2,}[\p{Script=Latin}]*/u)?.[0];
      if (gapped) {
        const word = gapped.replace(/_{2,}/, exercise.answers[0]).toLowerCase();
        if (word.length > 1 && visible.includes(word)) {
          copyGap += 1;
          if (copyExamples.length < 12) copyExamples.push(`${exercise.id}: ${gapped} → ${word}`);
        }
      }
    }
  }
  const repeated = [...frames.entries()].filter(([, ids]) => ids.length >= 3).sort((a, b) => b[1].length - a[1].length);
  console.log(`\n${chapter.id} ${chapter.title}: ${chapter.exercises.length} tasks, ${frames.size} distinct task frames`);
  for (const [key, ids] of repeated.slice(0, 5)) console.log(`  x${ids.length}  «${key}»  ${ids.slice(0, 6).join(', ')}`);
}
console.log(`\nGap tasks whose filled word is printed in the chapter's own theory/examples/vocabulary: ${copyGap} of ${totalGap}`);
console.log(copyExamples.join('\n'));
