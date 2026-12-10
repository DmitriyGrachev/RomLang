import assert from 'node:assert/strict';
import test from 'node:test';
import {lessonAnswerMask} from '../lib/course/lesson-word-help.ts';

test('word help masks entire answer tokens in every spelling and keeps grammatical labels', () => {
  const mask = lessonAnswerMask(['STUDENTI', 'ÎNCHID,ȘI', 'i']);
  assert.equal(mask.grammar('studént · м. р. · мн. ч. studenți'), 'studént · м. р. · мн. ч. …');
  assert.equal(mask.grammar('închíde · I спр. · eu închid, el închide'), 'închíde · I спр. · eu …, el închide');
  assert.equal(mask.text('Формы: doi student\u0326i şi o studentă.'), 'Формы: doi … … o studentă.');
  assert.equal(lessonAnswerMask(['student']).grammar('studént · м. р. · мн. ч. studenți'), '… · м. р. · мн. ч. studenți');
});
