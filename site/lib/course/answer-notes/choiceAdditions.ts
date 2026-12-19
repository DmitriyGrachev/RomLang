import type { AnswerNote } from './types.ts';

export const choiceAdditions: AnswerNote[] = [
  ['G.A0.02.retention.salut', 'Buna!', 'Bună!', 'orthography',
    'В Buna на конце обычная a. В приветствии Bună! над последней буквой нужна дужка.'],
  ['G.A0.02.retention.salut', 'Bunâ!', 'Bună!', 'orthography',
    'В Bunâ буква â передаёт другой звук. В конце приветствия Bună! нужна ă с дужкой.'],

  ['G.A0.03.retention.zi', 'pomi', 'zi', 'form',
    'В pomi конечная i смягчает m. В zi ты слышишь полноценный гласный звук i.'],

  ['G.A0.04.retention.hotel', 'cheie', 'hotel', 'form',
    'В cheie буква h отдельно не звучит. В начале hotel ты слышишь отдельный звук h.'],

  ['G.A0.07.practice.cafea', 'casă', 'cafea', 'form',
    'В casă ударение падает на первый слог. В cafea, как и в lucrez, ударный слог второй.'],
  ['G.A0.07.practice.studenti', 'zi', 'studenți', 'form',
    'В zi буква i даёт гласный звук. В studenți она смягчает ț без нового слога.'],

  ['G.A1.04.retention.telefon-rezerva', 'masculin', 'neutru', 'agreement',
    'Для мужского рода нужна пара un и doi. Здесь un telefon и două telefoane указывают на средний род — neutru.'],
  ['G.A1.04.retention.telefon-rezerva', 'feminin', 'neutru', 'agreement',
    'В женском роде вместо un было бы o. Пара un и două указывает на средний род — neutru.'],
];
