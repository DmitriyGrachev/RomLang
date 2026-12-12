// From site after npm run build. With --baseline report the previous build.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gzipSync} from 'node:zlib';
import {publishedCoverage} from '../../../lib/course/coverage-material.ts';

const dir = 'dist/client/';
const manifest = JSON.parse(fs.readFileSync(dir + '.vite/manifest.json', 'utf8'));
const app = 'app/components/CourseApp.tsx';
function closure(roots) {
  const files = new Set();
  function visit(key) {
    const item = manifest[key];
    assert.ok(item, key);
    if (files.has(item.file)) return;
    files.add(item.file);
    for (const file of item.css ?? []) files.add(file);
    for (const dep of item.imports ?? []) visit(dep);
  }
  roots.forEach(visit);
  return [...files];
}
function size(files) {
  let raw = 0, gzip = 0;
  for (const file of files) {
    const data = fs.readFileSync(dir + file);
    raw += data.length;
    gzip += gzipSync(data).length;
  }
  return {files: files.length, raw, gzip};
}
const roots = Object.keys(manifest).filter(key => manifest[key].isEntry || key === app);
const initial = closure(roots);
const dynamic = manifest[app].dynamicImports.filter(key =>
  /(?:^_|\/)(?:data|sync|client-sync-v2)(?:-|\.ts$)/.test(key));
assert.ok(dynamic.some(key => /(?:^_|\/)data[-.]/.test(key)), 'deferred catalog');
const total = closure([...roots, ...dynamic]);
const later = total.filter(file => !initial.includes(file));
// Scan for authored prompts, even if a future bundler changes the chunk names.
const markers = new Set(Object.values(publishedCoverage).flatMap(link =>
  link.transferPrompt ? [link.transferPrompt.slice(0, 40)] : []));
function coverage(files) {
  const found = new Set();
  for (const file of files) {
    const content = fs.readFileSync(dir + file, 'utf8');
    for (const key of markers) if (content.includes(key)) found.add(key);
  }
  return found.size;
}
const before = coverage(initial);
const delayed = coverage(later);
console.log({initial: size(initial), later: size(later), total: size(total), dynamic, before, delayed, markers: markers.size});
if (!process.argv.includes('--baseline')) {
  assert.equal(delayed, markers.size, 'sync needs all transfer prompts');
  assert.equal(before, 0, 'coverage should not block first render');
  assert.ok(size(initial).gzip < 306478, 'entry must stay below the e813480 baseline');
}
