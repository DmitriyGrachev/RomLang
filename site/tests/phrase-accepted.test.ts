import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog, wordRecallMap} from '../lib/course/data.ts';
import {fold, grade, normalize} from '../lib/course/engine.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {phraseMap, phraseRecall} from '../lib/course/phrase-catalog.ts';
import {emptySnapshot, validateEvent} from '../lib/course/record-engine.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {gradeGuestReview} from '../lib/course/view-data/review.ts';
import {gradingCatalog} from '../scripts/build-content-bundles.mjs';

function card(id: string) {
  const item = phraseRecall.get('phrase.A0.' + id);
  assert.ok(item, id);
  return item;
}

test('RU → RO принимает варианты уроков с тем же смыслом и регистром', () => {
  const examples = {
    '10.03': ['Puteți repeta?'],
    '10.04': ['Vă rog să vorbiți mai rar.'],
    '10.07': ['Dumneavoastră vorbiți engleză?'],
    '10.09': ['Ce înseamnă pungă?', 'Ce înseamnă “pungă”?'],
    '11.02': ['N-am.', 'Eu nu am.', 'Eu n-am.'],
    '12.02': ['Cât face în total?'],
    '12.05': ['Doi lei și cincizeci de bani.', '2 lei și 50 de bani.'],
    '12.06': ['Costă 10 lei.'],
    '12.09': ['20 de lei.'],
    '13.01': ['Am pentru dumneavoastră o comandă.'],
    '13.04': ['Apartamentul 10, etajul 2.', 'La apartamentul zece, la etajul doi.', 'Apartamentul nr. 10, etajul 2.'],
    '13.06': ['Acum cobor.'],
    '14.01': ['Mă numesc Ana.', 'Eu sunt Ana.'],
    '14.02': ['Cum vă cheamă?', 'Dumneavoastră cum vă numiți?', 'Pe dumneavoastră cum vă cheamă?'],
    '14.07': [
      'Stau la etajul cinci.', 'Locuiesc la etajul 5.', 'Eu stau la etajul 5.',
      'Eu locuiesc la cinci.', 'Eu stau la cinci.', 'Locuiesc la al cincilea etaj.',
    ],
    '14.09': ['Bine, mulțumesc. Dar dumneavoastră?'],
    '15.02': ['Unde este metroul?'],
    '15.06': ['Mă puteți lăsa la intrare?', 'Puteți să mă lăsați la intrare?'],
    '16.09': ['Pot plăti cu cardul?', 'Se poate plăti cu cardul?', 'Pot să achit cu cardul?'],
    '17.01': ['Cât e ora?', 'Cât este ceasul?'],
    '17.02': ['E trei.', 'Este ora trei.'],
    '17.03': ['E ora trei și jumătate.'],
    '17.05': ['Astăzi sau mâine?'],
    '18.09': ['Mi-e rău.', 'Îmi este rău.'],
    '19.03': ['Nu funcționează liftul.'],
    '19.04': ['Noi n-avem apă caldă.'],
    '20.03': ['Nu vă aud prea bine.'],
    '20.04': ['Vă sun în cinci minute.', 'Eu vă sun peste cinci minute.', 'Vă sun eu în 5 minute.', 'Vă sun înapoi peste 5 minute.'],
    '20.05': ['Puteți să-mi scrieți un mesaj?', 'Puteți să îmi scrieți un mesaj?'],
  };
  for (const [id, answers] of Object.entries(examples)) {
    for (const answer of answers) assert.ok(grade(answer, card(id)).correct, id + ' ' + answer);
  }
});

test('Сохраняются обращение, род, отрицание, числа и смысл самостоятельной реплики', () => {
  const rejected = {
    '09.06': ['Mersi!'],
    '09.07': ['Mulțumesc!'],
    '09.09': ['Te rog.', 'Cu plăcere!'],
    '10.03': ['Poți repeta?', 'Puteți repetați?', 'Puteți să repeta?', 'Puteți repetă?'],
    '11.02': ['Am.', 'Nu are.', 'N-am card.'],
    '11.04': ['Da, unu, vă rog.'],
    '12.01': ['Cât face în total?'],
    '12.05': ['250 lei.', 'Doi lei.', 'Doi lei și cinci bani.'],
    '12.06': ['Zece lei.', 'Costă 11 lei.'],
    '12.09': ['Douăzeci lei.'],
    '13.01': ['Am o comandă pentru tine.', 'Am un colet pentru dumneavoastră.'],
    '13.04': ['Apartamentul 10.', 'Apartamentul 2, etajul 10.', 'Apartamentul 10, etajul 5.'],
    '14.02': ['Cum te cheamă?', 'Cum te numiți?'],
    '14.07': ['La cinci.', 'La etajul 5.', 'Eu stau la doi.', 'Locuiesc la apartamentul 5.'],
    '14.09': ['Bine, mulțumesc.', 'Bine, mulțumesc. Dar tu?'],
    '16.03': ['O apă cu gaz, vă rog.'],
    '16.09': ['Pot plăti în numerar?', 'Pot să plăti cu cardul?', 'Plătesc cu cardul.'],
    '17.02': ['La trei.', 'E trei și jumătate.'],
    '17.03': ['E trei jumătate.', 'E patru și jumătate.'],
    '17.07': ['Sâmbătă sunt liberă.'],
    '17.08': ['Eu sunt liber sâmbătă.'],
    '19.04': ['Avem apă caldă.', 'N-avem apă rece.'],
    '20.03': ['Vă aud bine.', 'Vă aud rău.', 'Nu vă aud deloc.', 'Nu te aud bine.'],
    '20.04': ['Te sun în cinci minute.', 'Vă sun la cinci.', 'Vă sun în zece minute.'],
    '20.05': ['Poți să-mi scrii un mesaj?', 'Puteți să-mi scrieți adresa?', 'Puteți scrie un mesaj?'],
  };
  for (const [id, answers] of Object.entries(rejected)) {
    const item = card(id);
    for (const answer of answers) {
      assert.deepEqual(grade(answer, item), {correct: false, spelling: false, canonical: item.answers[0]}, id + ' ' + answer);
    }
  }
});

test('Образец остаётся первым, все варианты доступны в словаре, серверной проекции и гостевом повторении', () => {
  const projection = gradingCatalog();
  const wordRecall = new Map<string, {answers: string[]}>(JSON.parse(JSON.stringify(projection.wordRecall)));
  const server = {...catalog, wordIds: new Set(projection.wordIds), wordRecall};
  const snapshot = emptySnapshot();
  assert.equal(phraseMap.size, 113);
  assert.equal(wordRecall.size, wordRecallMap.size + phraseMap.size);
  for (const [wordId, {answers}] of wordRecallMap) {
    assert.deepEqual(wordRecall.get(wordId), {answers}, wordId);
  }
  for (const [wordId, {ro, ru, note}] of phraseMap) {
    const item = phraseRecall.get(wordId);
    assert.ok(item, wordId);
    assert.equal(item.answers[0], ro);
    assert.equal(item.prompt, [ru, note].filter(Boolean).join(' · '));
    assert.equal(new Set(item.answers.map(normalize)).size, item.answers.length, wordId);
    assert.deepEqual(catalog.wordRecall.get(wordId), item);
    assert.deepEqual(wordRecall.get(wordId), {answers: item.answers}, wordId);
    for (const answer of item.answers) {
      const event: LearningEvent = {
        id: 'check.' + wordId, type: 'wordReview', at: '2026-12-19T10:00:00Z',
        payload: {wordId, mode: 'recall', answer},
      };
      const checked = validateEvent(event, server, snapshot);
      assert.equal(checked.payload.rules, GRADING_RULES);
      assert.deepEqual(checked.payload.result, {correct: true, spelling: false, canonical: answer}, wordId);
      assert.deepEqual(gradeGuestReview(event, snapshot, item.answers), checked);
      // Без знаков română и româna совпадают. Приоритет у первого подходящего ключа.
      const plain = fold(answer);
      const canonical: string | undefined = item.answers.find(key => fold(key) === plain);
      assert.deepEqual(grade(plain, item), {correct: true, spelling: plain !== normalize(answer), canonical}, wordId);
    }
  }
});
