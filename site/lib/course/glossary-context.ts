import type { RomanianTextSegment } from './glossary-match.ts';

type Sense = [ru: string, note?: string];
type Reading = [phrase: string, meanings: Record<string, Sense>];

// These readings belong only to the indicated words in an uninterrupted phrase.
const readings: Reading[] = [
  ['acestei fete', { fete: ['девочке; девочки (ед. ч.)', 'После acestei это единственное число. Дательный падеж — «этой девочке», родительный — «этой девочки».'] }],
  ['el lucra', { lucra: ['работал', 'Imperfect от a lucra. Действие длилось или повторялось в прошлом.'] }],
  ['ea lucra', { lucra: ['работала', 'Imperfect от a lucra. Действие длилось или повторялось в прошлом.'] }],
  ['ora de română', { ora: ['урок', 'Ora de română — урок румынского языка.'] }],
  ['al doilea', { al: ['в сочетании al doilea — второй'], doilea: ['второй'] }],
  ['al treilea', { al: ['в сочетании al treilea — третий'], treilea: ['третий'] }],
  ['pisica bunicii', { bunicii: ['бабушки', 'Чья кошка? Форма родительного падежа от bunică.'] }],
  ['te schimbi', { schimbi: ['переодеваешься', 'A se schimba — переодеваться.'] }],
  ['mă schimb după masă', { schimb: ['переоденусь', 'Mă schimb după masă — переоденусь после еды.'] }],
  ['cam strâmți', { cam: ['немного', 'Cam strâmți — тесноваты.'], strâmți: ['тесные', 'Cam strâmți — тесноваты.'] }],
  ['prea strâmți', { strâmți: ['тесные', 'Prea strâmți — слишком тесные.'] }],
  ['îmi vin bine', { vin: ['сидят', 'Îmi vin bine — на мне хорошо сидят.'] }],
  ['cum vă vin blugii', { vin: ['сидят', 'Cum vă vin blugii? — Как на вас сидят джинсы?'] }],
  ['cum vă vin aceștia', { vin: ['сидят', 'Так спрашивают, подходят ли брюки по размеру.'] }],
  ['cum vă vine tricoul', { vine: ['сидит; подходит', 'Cum vă vine tricoul? — Как на вас сидит футболка?'] }],
  ['la pachet', { la: ['в выражении la pachet — с собой'], pachet: ['с собой (la pachet)'] }],
  ['ba da', { ba: ['да, ещё как!', 'Так возражают на отрицательный вопрос. Nu știi să înoți? — Ba da! Ты не умеешь плавать? — Умею!'], da: ['да, ещё как!'] }],
  ['drept înainte', { drept: ['прямо'] }],
  ['să fie', { fie: ['быть', 'Форма глагола a fi после să.'] }],
  ['trandafirii roșii', { roșii: ['красные'] }],
  ['mie îmi plac', { mie: ['мне', 'Mie подчёркивает, кому именно что-то нравится.'] }],
  ['și mie', { mie: ['мне', 'Și mie — и мне, мне тоже.'] }],
  ['vă dor', { dor: ['болят', 'De când vă dor? — С каких пор у вас болят?'] }],
  ['mă dor', { dor: ['болят', 'Mă dor genunchii — у меня болят колени.'] }],
  ['mi-e dor', { dor: ['тоска', 'Mi-e dor de voi — я по вам скучаю.'] }],
  ['ne e dor', { dor: ['тоска', 'Ne e dor de tine — мы по тебе скучаем.'] }],
  ['să vină', { vină: ['прийти', 'Форма глагола a veni после să.'] }],
  ['nouă ne e dor', { nouă: ['нам', 'Nouă ne e dor — мы скучаем. Nouă выделяет тех, кто скучает.'] }],
  ['să fiu', { fiu: ['быть', 'Форма глагола a fi после să для первого лица единственного числа.'] }],
  ['prima dată', { prima: ['первая', 'Prima dată — в первый раз.'], dată: ['раз', 'Prima dată — в первый раз.'] }],
];

const byFirstWord = new Map<string, { words: string[]; meanings: Reading[1] }[]>();
for (const [phrase, meanings] of readings) {
  const words = phrase.split(' ');
  const group = byFirstWord.get(words[0]) ?? [];
  group.push({ words, meanings });
  byFirstWord.set(words[0], group);
}

export function contextualSegments(segments: RomanianTextSegment[], normalize: (text: string) => string) {
  const keys = segments.map(segment => segment.entry ? normalize(segment.text) : '');
  // Segments alternate words and separators. Punctuation breaks a reading.
  const result = segments.slice();
  keys.forEach((key, first) => {
    for (const { words, meanings } of byFirstWord.get(key) ?? []) {
      if (!words.every((word, i) => keys[first + 2 * i] === word &&
        (!i || /^[^\S\r\n]+$/u.test(segments[first + 2 * i - 1].text)))) continue;
      words.forEach((word, i) => {
        const index = first + 2 * i;
        const { text, entry } = segments[index];
        if (!entry || !meanings[word]) return;
        const [ru, note = ''] = meanings[word];
        const reading = { ...entry, ru, note };
        delete reading.meaningKind;
        result[index] = { text, entry: reading };
      });
    }
  });
  return result;
}
