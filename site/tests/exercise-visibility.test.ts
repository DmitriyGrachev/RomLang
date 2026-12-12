import assert from 'node:assert/strict';
import test from 'node:test';
import allowlist from '../content/coverage/practice-allowlist.json' with {type: 'json'};
import {deepChapters} from '../lib/course/deep.ts';
import {visibleExerciseText} from '../lib/course/exercise-visibility.ts';
import {detectKeys} from '../scripts/audit-practice.mjs';

test('open checks never display an accepted answer in the task or its headings', t => {
  const leaks: string[] = [];
  let checked = 0;
  for (const chapter of deepChapters) {
    for (const item of chapter.exercises) {
      if (item.mode === 'practice' || item.kind === 'choice') continue;
      checked++;
      for (const screen of ['practice', 'diagnostic', 'session', 'today', 'review'] as const) {
        const parts = new Set(visibleExerciseText(chapter, item, screen));
        if (screen === 'practice') {
          for (const access of [{role: 'training', retained: false}, {role: 'evidence', familiarAt: 1, retained: true}]) {
            for (const text of visibleExerciseText(chapter, item, screen, access)) parts.add(text);
          }
        }
        const matches = detectKeys({kind: item.kind, answers: item.answers, prompt: [...parts].join('\n')});
        if ('keyOpen' in matches && !Object.hasOwn(allowlist, item.id)) {
          leaks.push(item.id + ' ' + screen + ' ' + matches.keyOpen);
        }
      }
    }
  }
  t.diagnostic('Open checks including recovery: ' + checked);
  assert.deepEqual(leaks, []);
});
