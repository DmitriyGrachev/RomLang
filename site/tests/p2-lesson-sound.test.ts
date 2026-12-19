import assert from 'node:assert/strict';
import {register} from 'node:module';
import {test, type TestContext} from 'node:test';
import {setTimeout as wait} from 'node:timers/promises';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url);
const hooks = new URL('./fixtures/lesson-hook-harness.mjs', import.meta.url);
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(name, context, next) {
    if (name === 'react' && /\\/(lesson-audio.tsx|lesson-sound.ts)$/.test(context.parentURL))
      return next('${hooks}', context);
    return next(name, context);
  }`));
const {LessonAudio, useLessonSound} = await import('../app/screens/lesson-audio.tsx');
const {useRomanianVoice, hasRomanianVoice, isReplayKey} = await import('../lib/course/lesson-sound.ts');
const {roleVoice} = await import('../lib/course/audio-playback.ts');

const voice = (name: string, lang = 'ro-RO') => ({name, lang, voiceURI: name} as SpeechSynthesisVoice);
const alina = voice('Microsoft Alina Online');
const emil = voice('Microsoft Emil Online');
const other = voice('David', 'en-US');
const text = 'Mulțumesc, la fel!';
class Speech {
  text: string;
  voice?: SpeechSynthesisVoice;
  rate?: number;
  onstart?: () => void;
  onend?: () => void;
  onerror?: (event: {error: string}) => void;
  constructor(value: string) { this.text = value; }
}

const notes: number[] = [];
class FakeAudio {
  currentTime = 0;
  createOscillator() {
    return {
      frequency: {setValueAtTime(value: number) { notes.push(value); }},
      connect() {}, start() {}, stop() {},
    };
  }
  createGain() {
    return {gain: {setValueAtTime() {}, linearRampToValueAtTime() {}}, connect() {}, disconnect() {}};
  }
}

function setup(t: TestContext) {
  const spoken: Speech[] = [];
  const voices = [other, emil, alina];
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => voices,
    speak(u: Speech) { spoken.push(u); },
    cancel: t.mock.fn(),
  });
  const storage = new Map<string, string>();
  const win = Object.assign(new EventTarget(), {
    speechSynthesis: synth, AudioContext: FakeAudio,
    localStorage: {
      getItem: (key: string) => storage.get(key),
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  });
  Object.assign(globalThis, {window: win, SpeechSynthesisUtterance: Speech});
  const screen = mount();
  t.after(() => {
    screen.unmount();
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'SpeechSynthesisUtterance');
  });
  return {screen, synth, spoken, voices, win, storage};
}

test('П2 — роли и поздняя загрузка румынского голоса', t => {
  const {screen, synth, voices} = setup(t);
  assert.equal(roleVoice(voices, 0), alina);
  assert.equal(roleVoice(voices, 1), emil);
  assert.equal(roleVoice([other, alina], 1), alina);
  voices.splice(1);
  assert.equal(hasRomanianVoice(), false);
  assert.equal(screen.render(useRomanianVoice), false);
  screen.commit();
  voices.push(voice('Andrei', 'ro_MD'));
  synth.dispatchEvent(new Event('voiceschanged'));
  assert.equal(screen.render(useRomanianVoice), true);
  voices.pop();
  synth.dispatchEvent(new Event('voiceschanged'));
  assert.equal(screen.render(useRomanianVoice), false);
});

test('П2 — тихие сигналы, целая фраза, ручной запуск без автоматики и остановка', async t => {
  const {screen, synth, spoken, storage} = setup(t);
  storage.set('romlang.lesson.sound', 'off');
  const sound = screen.render(useLessonSound);
  assert.equal(sound.enabled, false);
  sound.toggle();
  screen.commit();
  sound.feedback(true, 'Bună! Ce faci?');
  await wait(0);
  spoken[0].onstart?.();
  spoken[0].onend?.();
  await wait(0);
  assert.deepEqual(spoken.map(u => u.text), ['Bună!', 'Ce faci?']);
  sound.feedback(false);
  assert.deepEqual(notes, [523, 784, 330, 247]);
  sound.toggle();
  assert.equal(screen.render(useLessonSound).enabled, false);
  assert.deepEqual([...storage.values()], ['off']);
  sound.feedback(true, text);
  await wait(0);
  assert.equal(spoken.length, 2);
  assert.equal(notes.length, 4);
  sound.play(text, true, 1);
  await wait(0);
  assert.equal(spoken[2].voice, emil);
  assert.equal(spoken[2].rate, 0.75);
  sound.stop();
  assert.equal(synth.cancel.mock.callCount(), 2);
  sound.toggle();
  assert.deepEqual([...storage.values()], ['on']);
});

test('П2 — автозапуск один раз, запрет без ошибки, повтор в поле и полное прослушивание', async t => {
  const {screen, spoken, win} = setup(t);
  const onPlayback = t.mock.fn();
  const render = (enabled = true) => {
    const player = screen.render(LessonAudio, {item: {id: 'ex', audio: text}, answered: false, enabled, onPlayback});
    const tree = screen.render(player.type, player.props);
    tree.props.ref.current = {closest: () => null, parentElement: {contains: () => true}};
    screen.commit();
    return tree;
  };
  render();
  screen.replayEffects();
  await wait(10);
  assert.equal(spoken.length, 1);
  spoken[0].onerror?.({error: 'not-allowed'});
  await wait(0);
  assert.equal(onPlayback.mock.callCount(), 0);
  render(false);
  render();
  await wait(10);
  assert.equal(spoken.length, 1);
  class Input { closest(selector: string) { return selector.includes('input') ? this : null; } }
  Object.assign(globalThis, {Element: Input});
  t.after(() => { Reflect.deleteProperty(globalThis, 'Element'); });
  const press = () => {
    const event = Object.assign(new Event('keydown', {cancelable: true}), {ctrlKey: true, code: 'Space'});
    Object.defineProperty(event, 'target', {value: new Input()});
    win.dispatchEvent(event);
    return event.defaultPrevented;
  };
  render(false);
  assert.equal(press(), true);
  await wait(0);
  assert.equal(spoken.length, 2);
  spoken[1].onstart?.();
  assert.equal(onPlayback.mock.callCount(), 0);
  spoken[1].onend?.();
  await wait(0);
  assert.deepEqual(onPlayback.mock.calls[0].arguments, [true]);
  screen.unmount();
  assert.equal(press(), false);
});

test('П2 — отмена ожидания, ошибка без румынского голоса и переход на другую реплику', async t => {
  const {screen, voices, win, synth, spoken} = setup(t);
  const sound = screen.render(useLessonSound);
  screen.commit();
  voices.splice(1);
  sound.play(text);
  sound.stop();
  voices.push(alina);
  synth.dispatchEvent(new Event('voiceschanged'));
  await wait(0);
  assert.equal(spoken.length, 0);
  Reflect.deleteProperty(win, 'speechSynthesis');
  sound.play(text);
  await wait(0);
  assert.match(screen.render(useLessonSound).message, /Румынский голос недоступен/);
  Object.assign(win, {speechSynthesis: synth});
  sound.play('Bună! Ce faci?');
  await wait(0);
  sound.play(text);
  spoken[0].onend?.();
  await wait(0);
  assert.deepEqual(spoken.map(u => u.text), ['Bună!', text]);
  assert.equal(screen.render(useLessonSound).message, '');
});

test('П2 — переход отменяет разбор до загрузки голоса и во время речи', async t => {
  const {screen, synth, spoken, voices} = setup(t);
  const step = (id: string) => {
    const sound = screen.render(useLessonSound, id);
    screen.commit();
    return sound;
  };
  voices.splice(1);
  step('a').feedback(true, text);
  const next = step('b');
  voices.push(alina);
  synth.dispatchEvent(new Event('voiceschanged'));
  await wait(0);
  assert.equal(spoken.length, 0);
  next.feedback(true, text);
  await wait(0);
  assert.equal(spoken.length, 1);
  const before = synth.cancel.mock.callCount();
  step('c');
  assert.ok(synth.cancel.mock.callCount() > before);
});

test('П2 — пропускает ввод, удержание клавиши и уже обработанные события', () => {
  for (const patch of [{ctrlKey: false}, {shiftKey: true}, {altKey: true}, {metaKey: true},
    {isComposing: true}, {defaultPrevented: true}, {repeat: true}, {code: 'Enter'}]) {
    const event: Partial<KeyboardEvent> = {ctrlKey: true, code: 'Space', ...patch};
    assert.equal(isReplayKey(event as KeyboardEvent), false);
  }
});
