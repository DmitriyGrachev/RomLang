// node insert-brief.mjs <site dir> <sample.json>: вставляет brief перед sections, не трогая остальной текст файла.
import {readFileSync, writeFileSync} from 'node:fs';
const [site, sample] = process.argv.slice(2);
const briefs = JSON.parse(readFileSync(sample, 'utf8'));
for (const [id, brief] of Object.entries(briefs)) {
  const file = `${site}/content/deep/${id.split('.')[1]}.json`;
  const text = readFileSync(file, 'utf8');
  const at = text.indexOf(`"id": "${id}"`);
  const sections = text.indexOf('\n    "sections": [', at);
  if (at < 0 || sections < 0) throw Error(id);
  const block = JSON.stringify(brief, null, 2).split('\n').map((line, i) => i ? '    ' + line : line).join('\n');
  const next = text.slice(0, sections) + '\n    "brief": ' + block + ',' + text.slice(sections);
  JSON.parse(next);
  writeFileSync(file, next);
}
