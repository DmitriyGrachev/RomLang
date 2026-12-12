export type PairMode = 'solo' | 'partner';

const cardA = {
  title: 'Карточка A · организатор мастерской',
  prompt: 'В субботу свободны две студии. В синей 12 мест, в зелёной 18. Обе доступны с 15 до 18 часов. Узнай размер группы и время приезда. Вместимость назови только в ответ на вопрос.',
};
const proposal = {
  title: 'Предложение A',
  prompt: 'Ответь на вопрос B. Предложи самую маленькую подходящую студию и самое раннее время начала. Начни обосновывать выбор. Открой реплику B до того, как закончишь мысль.',
  button: 'Я озвучил(а) предложение · открыть реплику B',
};
const change = {
  title: 'Новые сведения · B перебивает',
  line: 'Scuză-mă că te întrerup! Tocmai mi-au scris că mai vin patru colegi. Ei ajung abia la patru. Cum facem ca să participe toată lumea de la început?',
  prompt: 'A, вежливо попроси закончить мысль, вернись к исходному предложению и объясни, что придётся изменить. Сверь число мест и время. Предложи новый план и спроси мнение B.',
  button: 'Новый план предложен',
};

type Step = { title: string; prompt: string; button: string; line?: string; timed?: boolean };

export function pairSteps(mode: PairMode): Step[] {
  const solo = mode === 'solo';
  return [
    { ...cardA, button: solo ? 'Начать разговор · 4 минуты' : 'Скрыть и передать устройство B' },
    ...(solo ? [] : [
      { title: 'Передайте устройство B', prompt: 'A, отвернись. B, прочитай и запомни только свою карточку.', button: 'Открыть карточку B' },
      {
        title: 'Карточка B · представитель группы',
        prompt: 'Вас 10 человек. Вы приедете в 15 часов и должны уйти к 17. На мастерскую нужен целый час. Раскрой эти сведения в ответ на вопрос A. Спроси, сколько мест в каждой студии.',
        button: 'Скрыть карточку и начать разговор · 4 минуты',
      },
    ]),
    {
      title: 'Вопрос A',
      timed: true,
      prompt: 'Спроси по-румынски, сколько человек придёт, когда они будут на месте и сколько времени у них есть.',
      button: solo ? 'Вопрос задан · прочитать ответ' : 'Вопрос задан · слово B',
    },
    {
      title: 'Ответ и встречный вопрос B',
      timed: true,
      line: solo ? 'Suntem zece. Ajungem la trei și trebuie să plecăm la cinci. Atelierul durează o oră. Câte locuri sunt în fiecare sală?' : undefined,
      prompt: solo ? 'Прочитай реплику собеседника.' : 'B, ответь по своей карточке и задай встречный вопрос.',
      button: 'Перейти к ответу A',
    },
    { ...proposal, timed: true },
    { ...change, timed: true, prompt: (solo ? '' : 'B, произнеси реплику вслух. ') + change.prompt },
    {
      title: 'Согласование',
      timed: true,
      line: solo ? 'Dacă începem atunci, la ce oră terminăm? Îmi confirmi și sala, ca să anunț grupul?' : undefined,
      prompt: solo ? 'Устно подтверди студию, число участников, начало и конец занятия. Сформулируй итог для группы.' : 'B, уточни время окончания и предложи поправку при необходимости. A, повтори итог для группы. B, подтверди студию, число участников и время.',
      button: 'Закончить разговор',
    },
  ];
}

export function pairSecondsLeft(start: number, now: number) {
  return Math.max(0, 240 - Math.floor((now - start) / 1000));
}
