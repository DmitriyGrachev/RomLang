import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapters} from '../lib/course/deep.ts';
import {listeningAnswerKey} from '../lib/course/listening-answers.ts';

test('listening frames do not double a preposition when expanded with each short key', () => {
  const doubled = /(?:^|\s)(?:(spre|în|până|cu|la|de|din|pe|pentru)\s+\1|spre\s+la)(?=\s|[.,!?]|$)/iu;
  for (const {id, level, listening} of deepChapters) {
    for (const group of ['questions', 'transferQuestions'] as const) {
      // Check each side of the A2 comprehension contract before integration.
      if (level === 'A2') assert.equal(listening[group].length, 4, id + ' ' + group);
      for (const question of listening[group]) {
        for (const answer of listeningAnswerKey(question).answers) {
          assert.doesNotMatch(answer, doubled, id + ' ' + group + ' ' + answer);
        }
      }
    }
  }
});
