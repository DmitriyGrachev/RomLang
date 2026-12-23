import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseDialogue, dialogueCompleted, dialogueStep, dialogueTurns, missingLine,
  resumeStep, talkPrompt, type Dialogue,
} from '../lib/course/dialogues.ts';
import { dialoguePayload } from '../lib/course/dialogue-ids.ts';
import type { Snapshot, DialoguePayload } from '../lib/course/types.ts';
import { readFileSync } from 'node:fs';
import { speakingPath } from '../lib/course/speaking-route.ts';
import {
  dialogueVoice, hidePartnerText, resourcesForLevel, speakerVoices, talkResources,
} from '../lib/course/talk-resources.ts';

const first: Dialogue = {
  id: 'D.A1.03.1', chapterId: 'G.A1.03', title: 'В кафе', scene: 'Закажи чай.',
  you: 'Гость', partner: { name: 'Официант', role: 'официант' },
  checks: [{ ru: 'Гость хочет чай.', ok: true }, { ru: 'Гость хочет кофе.', ok: false }],
  lines: [
    { who: 'Гость', ro: 'Bună ziua!', ru: 'Добрый день!' },
    { who: 'Официант', ro: 'Ce doriți?', ru: 'Что желаете?' },
    { who: 'Гость', ro: 'Un ceai, vă rog.', ru: 'Чай, пожалуйста.' },
    { who: 'Официант', ro: 'Imediat!', ru: 'Сейчас!' },
  ],
};
const second = { ...first, id: 'D.A1.03.2' };
const topic = { ...first, chapterId: 'T.FAMILY', id: 'D.T.FAMILY.1' };
const old = {} as Snapshot;

test('диапазоны включают оба края и промежуточные уровни', () => {
  for (const level of ['A1', 'A2', 'B1', 'B2'] as const) {
    const titles = resourcesForLevel(level).map(row => row[0]);
    assert.ok(titles.some(title => title.startsWith('Cooljugator')));
    assert.equal(titles.some(title => title.startsWith('STB,')), level.startsWith('B'));
    assert.equal(titles.some(title => title.startsWith('TPBI,')), level === 'A2' || level === 'B1');
    assert.doesNotMatch(titles.join(' '), /перенос/iu);
  }
});

test('голос зависит от имени даже при смене сторон и двух женских ролях', () => {
  for (const you of ['Dan', 'Ana', 'Irina']) {
    for (const who of ['Ana', 'Maria', 'Mara', 'Ioana', 'Irina', 'Ана', 'Мария']) {
      assert.equal(dialogueVoice(who, you), 0);
    }
    for (const who of ['Dan', 'Paul', 'Ion', 'Mircea']) assert.equal(dialogueVoice(who, you), 1);
  }
});

test('вопрос виден без голоса, при подсказке и при сравнении с образцом', () => {
  assert.equal(hidePartnerText(4, false, false, true), true);
  assert.equal(hidePartnerText(3, false, false, true), false);
  assert.equal(hidePartnerText(4, true, false, true), false);
  assert.equal(hidePartnerText(4, false, false, false), false);
  for (const audible of [false, true]) assert.equal(hidePartnerText(4, false, true, audible), false);
});

test('ручной переход запоминает выбранный шаг без отметки о завершении', () => {
  const trainer = readFileSync(new URL('../app/screens/DialogueTrainer.tsx', import.meta.url), 'utf8');
  assert.match(trainer, /record\(false, n\)/);
  for (const step of [1, 2, 3, 4] as const) {
    const snapshot = saved(first, step, false);
    assert.equal(resumeStep(snapshot, first.id), step);
    assert.equal(dialogueCompleted(snapshot, first.chapterId), false);
  }
});

test('следующий урок берётся из каталога, включая уроки без разговоров и B1', () => {
  const screen = readFileSync(new URL('../app/screens/TalkPage.tsx', import.meta.url), 'utf8');
  assert.match(screen, /chapters: index\.deep\.map/);
  assert.match(screen, /speakingPath\(chapters, snapshot\.preferences\)\.required/);
  // «На слух» without a lesson used to open an empty page.
  assert.match(screen, /navigate\('listening', listening\)/);
  assert.doesNotMatch(screen, /navigate\('listening'\)/);
  const ids = ['G.A1.03', 'G.A1.25', 'G.A1.04', 'G.A2.10', 'G.A2.12', 'G.A2.11', 'G.B1.01'];
  for (const route of ['fast', 'full'] as const) {
    const order = speakingPath(ids, {route}).required;
    assert.equal(order[order.indexOf('G.A1.03') + 1], 'G.A1.25');
    assert.equal(order[order.indexOf('G.A2.10') + 1], 'G.A2.12');
    assert.equal(order[order.indexOf('G.A2.11') + 1], 'G.B1.01');
  }
});
function saved(d: Dialogue, step: DialoguePayload['step'], ok = true) {
  const payload = dialoguePayload({ dialogueId: d.id, chapterId: d.chapterId, step, ok });
  return { ...old, dialogues: { [d.id]: { ...payload, at: '2026-01-01T10:00:00Z' } } };
}

test('старый снимок и пустой пакет не дают ложного прогресса', () => {
  assert.equal(dialogueStep(old, first.id), 0);
  assert.equal(dialogueCompleted(old, first.chapterId), false);
  assert.equal(resumeStep(old, first.id), 1);
  assert.equal(chooseDialogue(old, []), undefined);
  assert.equal(chooseDialogue(old, [first], 'unknown'), undefined);
});

test('после успеха продолжаем со следующего шага, после повтора остаёмся на том же', () => {
  assert.equal(resumeStep(saved(first, 1), first.id), 2);
  assert.equal(resumeStep(saved(first, 3), first.id), 4);
  assert.equal(resumeStep(saved(first, 4, false), first.id), 4);
  assert.equal(dialogueCompleted(saved(first, 4, false), first.chapterId), false);
  assert.equal(dialogueCompleted(saved(first, 4), first.chapterId), true);
  assert.equal(resumeStep(saved(first, 4), first.id), 1);
});

test('адреса урока, отдельной сцены и темы выбирают нужный разговор', () => {
  const all = [first, second, topic];
  assert.equal(chooseDialogue(saved(second, 2), all, first.chapterId), second);
  assert.equal(chooseDialogue(saved(first, 4), all, first.chapterId), second);
  assert.equal(chooseDialogue(saved(first, 4), all, first.id), first);
  assert.equal(chooseDialogue(saved(first, 4), all), topic);
  assert.equal(chooseDialogue(old, all, topic.chapterId), topic);
  assert.equal(dialogueCompleted(saved(topic, 4), topic.chapterId), true);
});

test('повторяем все реплики, отвечаем только за себя, включая первую реплику', () => {
  assert.deepEqual(dialogueTurns(first, 2), [0, 1, 2, 3]);
  assert.deepEqual(dialogueTurns(first, 3), [0, 2]);
  assert.deepEqual(dialogueTurns(first, 4), [0, 2]);
  const gap = missingLine(first)!;
  assert.equal(gap.at, 2);
  assert.equal(gap.choices.filter(s => s === gap.answer).length, 1);
  assert.equal(missingLine({ ...first, lines: first.lines.slice(0, 2) }), undefined);
});

test('текст для вставки содержит только учебные данные, уровень темы берётся из урока', () => {
  const prompt = talkPrompt({ ...first, privateNote: 'исключить' } as Dialogue);
  for (const text of ['A1', first.scene, first.you, first.partner.role, 'doriți', 'Gata!']) {
    assert.ok(prompt.includes(text));
  }
  assert.doesNotMatch(prompt, /исключить|D\.A1|https?:/);
  assert.match(talkPrompt(topic, 'A2'), /A2/);
});

test('20 разных ссылок и 15 минут на каждое задание', () => {
  assert.equal(talkResources.length, 20);
  assert.equal(new Set(talkResources.map(row => row[1])).size, 20);
  for (const [, url, access, , task] of talkResources) {
    assert.equal(new URL(url).protocol, 'https:');
    assert.match(access, /^[AB][12]/);
    assert.equal([...task.matchAll(/(\d+) —/g)].reduce((sum, match) => sum + Number(match[1]), 0), 15);
  }
});

test('в каждом разговоре у собеседников разные голоса, у партнёра голос по имени', () => {
  const dialogues = ['A0', 'A1', 'A2', 'B1', 'B2', 'topics'].flatMap(name =>
    JSON.parse(readFileSync(new URL('../content/dialogues/' + name + '.json', import.meta.url), 'utf8')) as Dialogue[]);
  assert.equal(dialogues.length, 202);
  for (const { id, you, partner, lines } of dialogues) {
    const voices = speakerVoices([partner.name, you]);
    assert.notEqual(voices.get(partner.name), voices.get(you), id);
    for (const { who } of lines) assert.ok(voices.has(who), id + ' ' + who);
  }
  assert.deepEqual([...speakerVoices(['Maria', 'Ana'])], [['Maria', 0], ['Ana', 1]]);
  assert.deepEqual([...speakerVoices(['Dan', 'Paul'])], [['Dan', 1], ['Paul', 0]]);
});
