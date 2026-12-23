import assert from "node:assert/strict";
import { register } from "node:module";
import { test, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { mount } from "./fixtures/lesson-hook-harness.mjs";
import {
  playCourseAudio, preferVoice, selectVoice, stopCourseAudio,
} from "../lib/course/audio-playback.ts";
import { clipUrl, lookupKey, studioCues, type CourseCue } from "../lib/course/audio-manifest.ts";
import { collect, collectExercises, inventory, sha, voiceProfile } from "../scripts/build-audio-manifest.mjs";
import { gapWord } from "../lib/course/gap-word.ts";

const phrase = "Bună ziua!";
const lines = [phrase, "Mulțumesc!", "Cu plăcere!"];
const file = "placeholder";
const voice = { name: "Andrei", lang: "ro-RO", voiceURI: "ro1", localService: true };
const other = { ...voice, lang: "en-US", name: "David", voiceURI: "en" };

class Utterance {
  text: string;
  voice?: typeof voice;
  rate = 1;
  onstart?: () => void;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
  constructor(text: string) { this.text = text; }
}

type Mode = "ok" | "404" | "mime" | "corrupt" | "decode" | "blocked" | "missing" | "pending";
function browser(t: TestContext, mode: Mode) {
  const spoken: Utterance[] = [];
  const sources: string[] = [];
  const errors: string[] = [];
  const files: string[] = [];
  const media: AudioStub[] = [];
  const voices: (typeof voice)[] = [];
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => voices,
    speak(u: Utterance) { spoken.push(u); u.onstart?.(); },
    cancel: t.mock.fn(),
  });
  const win = Object.assign(new EventTarget(), { speechSynthesis: synth });
  class AudioStub {
    playbackRate = 1;
    paused = false;
    onplaying?: () => void;
    onended?: () => void;
    onerror?: () => void;
    canPlayType() { return "probably"; }
    async play() {
      media.push(this);
      if (mode === "pending") return;
      if (mode === "blocked") throw new DOMException("", "NotAllowedError");
      if (mode === "decode") this.onerror?.();
      else this.onplaying?.();
    }
    pause() { this.paused = true; }
  }
  const globals = { window: win, SpeechSynthesisUtterance: Utterance, Audio: AudioStub };
  Object.assign(globalThis, globals);
  t.after(() => {
    stopCourseAudio();
    preferVoice("");
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const shard = Object.fromEntries(lines.map(text => [lookupKey(sha(text)), {
    key: sha("key" + text), voice: "Alina", bytes: file.length, fileSha256: sha(file), durationMs: 1000,
  }]));
  const requests = t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === "/audio/v1/index.json") return Response.json({ shards: lines.map(s => sha(s).slice(0, 2)) });
    if (url.endsWith(".json")) return Response.json(mode === "missing" ? {} : shard);
    files.push(url);
    if (mode === "404") return new Response("", { status: 404 });
    return new Response(mode === "corrupt" ? "Placeholder" : file, {
      headers: { "content-type": mode === "mime" ? "text/html" : "audio/ogg" },
    });
  });
  const attempt = {
    cues: [{ text: phrase }] as CourseCue[], rate: 0.75,
    onSource: (s: string) => sources.push(s), onFallback: (s: string) => errors.push(s),
    onComplete: t.mock.fn(), onPlay: t.mock.fn(), onStop: t.mock.fn(),
  };
  return { win, synth, media, spoken, sources, errors, files, voices, requests, attempt };
}

async function until(condition: () => boolean) {
  const limit = Date.now() + 1500;
  while (!condition()) {
    if (Date.now() > limit) assert.fail("Проигрыватель не перешёл к ожидаемому состоянию");
    await setImmediate();
  }
}

test("файл без голосов, 0,75×, только одна следующая реплика, завершение после последней", async t => {
  const b = browser(t, "ok");
  playCourseAudio({ ...b.attempt, cues: lines.map(text => ({ text })) });
  await until(() => b.files.length === 2);
  assert.deepEqual(b.files, lines.slice(0, 2).map(text => clipUrl(sha("key" + text))));
  assert.equal(b.media.length, 1);
  assert.equal(b.media[0].playbackRate, 0.75);
  assert.match(b.sources[0], /Файл · Alina · 0,75×/);
  for (let i = 0; i < lines.length; i++) {
    await until(() => b.media.length === i + 1);
    assert.equal(b.attempt.onComplete.mock.callCount(), 0);
    b.media[i].onended?.();
  }
  await until(() => b.attempt.onComplete.mock.callCount() === 1);
  assert.equal(b.attempt.onPlay.mock.callCount(), 1);
  assert.equal(b.files.length, 3);
  assert.deepEqual(b.spoken, []);
  assert.deepEqual(b.errors, []);
});

for (const mode of ["404", "mime", "corrupt", "decode", "missing"] as const) {
  test(mode + " → только румынский голос, одна попытка и одно завершение", async t => {
    const b = browser(t, mode);
    b.voices.push(other, voice);
    playCourseAudio(b.attempt);
    await until(() => b.spoken.length === 1);
    const u = b.spoken[0];
    assert.equal(u.voice, voice);
    assert.equal(u.rate, 0.75);
    assert.equal(u.text, phrase);
    assert.match(b.sources[0], /Браузер · Andrei · ro-RO · локально/);
    u.onend?.();
    u.onend?.();
    await until(() => b.attempt.onComplete.mock.callCount() === 1);
    assert.equal(b.attempt.onPlay.mock.callCount(), 1);
    assert.deepEqual(b.errors, []);
  });
}

test("поздний voiceschanged, предпочтение выбранного голоса, темп сценария один раз", async t => {
  const b = browser(t, "missing");
  const second = { ...voice, lang: "ro_MD", voiceURI: "ro2" };
  assert.equal(selectVoice([second, voice] as SpeechSynthesisVoice[]), voice);
  preferVoice("ro2");
  const listener = t.mock.method(b.synth, "addEventListener");
  playCourseAudio({ ...b.attempt, cues: [{ text: phrase, pace: "slow" }], rate: 1 });
  await until(() => listener.mock.callCount() > 0);
  b.voices.push(other);
  b.synth.dispatchEvent(new Event("voiceschanged"));
  assert.equal(b.spoken.length, 0);
  b.voices.push(voice, second);
  b.synth.dispatchEvent(new Event("voiceschanged"));
  await until(() => b.spoken.length === 1);
  assert.equal(b.spoken[0].voice, second);
  assert.equal(b.spoken[0].rate, 0.8);
});

test("нет румынского голоса — инструкция без ответа, списания и автопроизношения", async t => {
  const b = browser(t, "missing");
  b.voices.push(other);
  playCourseAudio(b.attempt);
  await new Promise(resolve => setTimeout(resolve, 2000));
  await until(() => b.errors.length > 0);
  assert.equal(b.spoken.length, 0);
  assert.match(b.errors[0], /Edge.*Andrei.*Windows/);
  assert.ok(!b.errors[0].includes(phrase));
  assert.equal(b.attempt.onPlay.mock.callCount(), 0);
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
});

test("отмена во время загрузки и сразу после ended исключает поздний onComplete", async t => {
  const b = browser(t, "ok");
  const stop = playCourseAudio(b.attempt);
  stop();
  playCourseAudio(b.attempt);
  await until(() => b.media.length === 1);
  b.media[0].onended?.();
  stopCourseAudio();
  await setImmediate();
  assert.equal(b.attempt.onPlay.mock.callCount(), 1);
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
  assert.equal(b.media.length, 1);
  assert.deepEqual(b.errors, []);
});

test("отмена при ожидании голоса и во время речи не запускает следующую реплику", async t => {
  const b = browser(t, "missing");
  const listener = t.mock.method(b.synth, "addEventListener");
  const stop = playCourseAudio(b.attempt);
  await until(() => listener.mock.callCount() > 0);
  stop();
  b.voices.push(voice);
  b.synth.dispatchEvent(new Event("voiceschanged"));
  playCourseAudio({ ...b.attempt, cues: lines.map(text => ({ text })) });
  await until(() => b.spoken.length === 1);
  const lateEnd = b.spoken[0].onend;
  stopCourseAudio();
  lateEnd?.();
  await setImmediate();
  assert.equal(b.synth.cancel.mock.callCount(), 1);
  assert.equal(b.spoken.length, 1);
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
  assert.deepEqual(b.errors, []);
});

test("смена кнопки, уход со страницы, поздние события и отказ в допуске", async t => {
  const b = browser(t, "ok");
  const stop = playCourseAudio(b.attempt);
  await until(() => b.media.length === 1);
  const oldEnd = b.media[0].onended;
  playCourseAudio({ ...b.attempt, rate: 1 });
  await until(() => b.media.length === 2);
  stop();
  oldEnd?.();
  assert.ok(b.media[0].paused);
  assert.equal(b.media[1].paused, false);
  assert.equal(b.media[1].playbackRate, 1);
  b.win.dispatchEvent(new Event("pagehide"));
  assert.ok(b.media[1].paused);
  playCourseAudio({ ...b.attempt, canPlay: () => false });
  await until(() => b.attempt.onStop.mock.callCount() === 3);
  assert.equal(b.media.length, 2);
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
  assert.deepEqual(b.errors, []);
});

test("нельзя подменять язык, читать разметку и раскрывать текст после блокировки звука", async t => {
  const b = browser(t, "blocked");
  b.voices.push(voice);
  playCourseAudio({ ...b.attempt, cues: [{ text: "Заполни ___" }] });
  assert.equal(b.requests.mock.callCount(), 0);
  playCourseAudio(b.attempt);
  await until(() => b.errors.length === 2);
  assert.match(b.errors[1], /ещё раз/);
  assert.equal(b.spoken.length, 0);
  assert.equal(b.attempt.onPlay.mock.callCount(), 0);
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
});

test("частичный звук расходует один старт без повтора голосом и без завершения", async t => {
  const b = browser(t, "ok");
  b.voices.push(voice);
  playCourseAudio(b.attempt);
  await until(() => b.media.length === 1);
  b.media[0].onerror?.();
  await until(() => b.errors.length === 1);
  assert.match(b.errors[0], /Повтори/);
  assert.equal(b.spoken.length, 0);
  assert.equal(b.attempt.onPlay.mock.callCount(), 1);
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
});

async function checkSpokenAnswer(b: ReturnType<typeof browser>, text: string, i: number) {
  playCourseAudio({ ...b.attempt, cues: [{ text }] });
  await until(() => b.spoken.length === i + 1);
  assert.equal(b.spoken[i].text, text);
  b.spoken[i].onend?.();
  await until(() => b.attempt.onComplete.mock.callCount() === i + 1);
}

test("синтетические ответы на полное слово и фрагмент звучат как в описи", async t => {
  const b = browser(t, "missing");
  b.voices.push(voice);
  const { add, clips } = inventory(voiceProfile("google"));
  const cases = [
    ["Напишите слово целиком: __r", "cer", "cer"],
    ["Восстановите слово целиком: ___te", "ghete", "ghete"],
    ["Вставьте фрагмент: bun___", "ă", "bună"],
  ];
  for (const [i, [prompt, answer, expected]] of cases.entries()) {
    collectExercises(add, [{ id: expected, prompt, answers: [answer] }], {}, new Set());
    const text = gapWord(prompt, answer) ?? answer;
    assert.equal(text, expected);
    const clip = [...clips.values()].find(c => c.origins.some((o: { id: string; field: string }) =>
      o.id === expected && o.field === "answers.0"));
    assert.equal(clip?.spokenText, text);
    await checkSpokenAnswer(b, text, i);
  }
});

test("ответы A0 на экране, в описи и в голосе браузера совпадают", async t => {
  const { deepChapterMap } = await import("../lib/course/deep.ts");
  const b = browser(t, "missing");
  b.voices.push(voice);
  const clips = collect(voiceProfile("google"), ["A0"]);
  const cases = [
    ["G.A0.05.practice.cer", "cer"],
    ["G.A0.05.retention.ghete", "ghete"],
    ["G.A0.09.practice.02", "Bună ziua!"],
    ["G.A0.20.retention.01", "Acum nu vă aud deloc."],
  ];
  for (const [i, [id, expected]] of cases.entries()) {
    const chapter = deepChapterMap.get(id.split(".").slice(0, 3).join("."))!;
    const exercise = chapter.exercises.find(e => e.id === id)!;
    const canonical = exercise.answers![0];
    const text = gapWord(exercise.prompt, canonical) ?? canonical;
    const clip = clips.find(c => c.origins.some((o: { id: string; field: string }) =>
      o.id === id && o.field === "answers.0"));
    assert.equal(text, expected);
    assert.equal(clip?.spokenText, text);
    await checkSpokenAnswer(b, text, i);
  }
});

test("отказы синтезатора после сбоя файла и два конца без onstart не расходуют лимит", async t => {
  const b = browser(t, "decode");
  b.voices.push(voice);
  b.synth.speak = u => b.spoken.push(u);
  for (let i = 0; i < 3; i++) {
    playCourseAudio(b.attempt);
    await until(() => b.spoken.length === i + 1);
    const u = b.spoken[i];
    const lateStart = u.onstart;
    if (i < 2) u.onerror?.({ error: "not-allowed" });
    else {
      // A line that ends without a start is said once more.
      u.onend?.();
      await until(() => b.spoken.length === i + 2);
      assert.equal(b.errors.length, i);
      b.spoken[i + 1].onend?.();
    }
    lateStart?.();
    await until(() => b.errors.length === i + 1);
  }
  assert.match(b.errors[0], /ещё раз/);
  assert.match(b.errors[2], /Голос не ответил/);
  assert.equal(b.sources.length, 0);
  assert.equal(b.attempt.onPlay.mock.callCount(), 0);
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
});

test("потерянная реплика звучит со второй попытки, а остановка отменяет повтор", async t => {
  const b = browser(t, "missing");
  b.voices.push(voice);
  b.synth.speak = u => b.spoken.push(u);
  playCourseAudio(b.attempt);
  await until(() => b.spoken.length === 1);
  b.spoken[0].onerror?.({ error: "interrupted" });
  await until(() => b.spoken.length === 2);
  assert.equal(b.spoken[1].text, phrase);
  b.spoken[1].onstart?.();
  b.spoken[1].onend?.();
  await until(() => b.attempt.onComplete.mock.callCount() === 1);
  assert.equal(b.attempt.onPlay.mock.callCount(), 1);
  const stop = playCourseAudio(b.attempt);
  await until(() => b.spoken.length === 3);
  b.spoken[2].onerror?.({ error: "synthesis-failed" });
  await setImmediate();
  stop();
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(b.spoken.length, 3);
  assert.deepEqual(b.errors, []);
});

test("у каждого собеседника свой голос: женский и мужской по имени, одинаковых различает очередь", async t => {
  const roles = (script: string, key = "G.A1.02.main") => studioCues(key, script).map(cue => cue.role);
  assert.deepEqual(roles("Dan: Bună!\nAna: Bună!\nDan: Ce faci?"), [1, 0, 1]);
  assert.deepEqual(roles("Ana: Bună!\nLuca: Bună!"), [0, 1]);
  assert.deepEqual(roles("Mara: Bună!\nAna: Bună!\nMara: Pa!"), [0, 1, 0]);
  assert.deepEqual(roles("Paul: Bună!\nDan: Bună!"), [1, 0]);
  assert.deepEqual(roles("Ana merge la gară. Trenul pleacă la opt."), [undefined]);
  assert.deepEqual(roles("Ai un minut, Ana?\nSigur, Paul.", "G.B2.37.transfer"), [1, 0]);
  const b = browser(t, "missing");
  const alina = { ...voice, name: "Alina", voiceURI: "alina" };
  const emil = { ...voice, name: "Emil", voiceURI: "emil" };
  b.voices.push(emil, alina);
  playCourseAudio({ ...b.attempt, cues: studioCues("G.A1.02.main", "Dan: Bună!\nAna: Bună seara!") });
  await until(() => b.spoken.length === 1);
  assert.equal(b.spoken[0].voice?.name, "Emil");
  b.spoken[0].onend?.();
  await until(() => b.spoken.length === 2);
  assert.equal(b.spoken[1].voice?.name, "Alina");
});

test("запоздалый playing после ошибки файла, откат на голос и следующий файл списывают один старт", async t => {
  const b = browser(t, "pending");
  b.voices.push(voice);
  b.synth.speak = u => b.spoken.push(u);
  const canPlay = () => b.attempt.onPlay.mock.callCount() === 0;
  playCourseAudio({ ...b.attempt, canPlay, cues: [{ text: " Buna\u0306  ziua! " }, { text: lines[1] }] });
  await until(() => b.media.length === 1);
  const stale = b.media[0].onplaying;
  b.media[0].onerror?.();
  stale?.();
  await until(() => b.spoken.length === 1);
  assert.equal(b.spoken[0].text, phrase);
  assert.equal(b.attempt.onPlay.mock.callCount(), 0);
  b.spoken[0].onstart?.();
  b.spoken[0].onstart?.();
  b.spoken[0].onend?.();
  await until(() => b.media.length === 2);
  b.media[1].onplaying?.();
  b.media[1].onended?.();
  await until(() => b.attempt.onComplete.mock.callCount() === 1);
  assert.equal(b.attempt.onPlay.mock.callCount(), 1);
  assert.equal(b.sources.length, 2);
  assert.deepEqual(b.errors, []);
});

test("отзыв допуска во время декодирования исключает старт и откат", async t => {
  const b = browser(t, "pending");
  let allowed = true;
  playCourseAudio({ ...b.attempt, canPlay: () => allowed });
  await until(() => b.media.length === 1);
  allowed = false;
  b.media[0].onplaying?.();
  await until(() => b.attempt.onStop.mock.callCount() === 1);
  assert.equal(b.media[0].paused, true);
  assert.equal(b.attempt.onPlay.mock.callCount(), 0);
  assert.equal(b.spoken.length, 0);
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
});

for (const mode of ["ok", "decode"] as const) {
  test(mode + " → отказ записи listen сразу останавливает начавшийся звук", async t => {
    const b = browser(t, mode);
    b.voices.push(voice);
    const onPlay = t.mock.fn(() => false);
    playCourseAudio({ ...b.attempt, onPlay });
    await until(() => b.attempt.onStop.mock.callCount() === 1);
    assert.equal(onPlay.mock.callCount(), 1);
    assert.equal(b.media[0].paused, true);
    assert.equal(b.synth.cancel.mock.callCount(), mode === "ok" ? 0 : 1);
    assert.equal(b.sources.length, 0);
    assert.equal(b.attempt.onComplete.mock.callCount(), 0);
    assert.deepEqual(b.errors, []);
  });
}

function elements(tree: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(tree)) return [];
  return [tree, ...elements(tree.props.children as ReactNode)];
}

register("./fixtures/jsx-loader.mjs", import.meta.url, {
  data: { lessonInteractions: true, examInteractions: true, sayButtonInteractions: true },
});

test("▶ оставляет статус пустым при озвучке и сообщает об отсутствии голоса", async t => {
  const { SayButton } = await import("../app/ds/SayButton.tsx");
  const b = browser(t, "missing");
  b.voices.push(voice);
  const button = mount();
  t.after(() => button.unmount());
  const view = () => {
    const tree = button.render(SayButton, { text: phrase });
    button.commit();
    return elements(tree);
  };
  const status = () => view().find(e => e.props.role === "status")?.props.children;
  const play = () => (view().find(e => e.props["aria-label"] === "Послушать")!.props.onClick as () => void)();
  play();
  await until(() => b.spoken.length === 1);
  assert.equal(status(), "");
  b.spoken[0].onend?.();
  b.synth.speak = u => u.onerror?.({ error: "voice-unavailable" });
  play();
  await until(() => Boolean(status()));
  assert.match(String(status()), /Румынский голос недоступен/);
});

test("G.A0.07: разметка видна, а кнопка, опись и голос используют обычное написание", async t => {
  const { LessonExample } = await import("../app/screens/lesson-article.tsx");
  const { SayButton } = await import("../app/ds/SayButton.tsx");
  const { RomanianText } = await import("../app/ds/RomanianText.tsx");
  const { deepChapterMap } = await import("../lib/course/deep.ts");
  const chapter = deepChapterMap.get("G.A0.07")!;
  const clips = collect(voiceProfile(), ["A0"]);
  const b = browser(t, "missing");
  b.voices.push(voice);
  const words = [
    "casă", "cafea", "masă", "București", "bună", "mulțumesc", "România", "aici", "oraș",
    "frumos", "carte", "farmacie", "familie", "a cânta", "a merge", "lucrez", "pomi", "ochi",
  ];
  assert.equal(chapter.examples.length, words.length);
  const cases = chapter.examples.map((example, i) => ({
    example, field: `examples.${i}.ro`, expected: words[i],
  }));
  cases.push({ example: chapter.contrasts[3].right, field: "contrasts.3.right.ro", expected: "lucru" });
  for (const [i, { example, field, expected }] of cases.entries()) {
    const view = elements(LessonExample({ example }));
    assert.equal(view.find(e => e.type === RomanianText)?.props.children, example.ro);
    const text = view.find(e => e.type === SayButton)?.props.text;
    assert.equal(text, expected, field);
    const clip = clips.find(c => c.origins.some((o: { id: string; field: string; raw?: string }) =>
      o.id === chapter.id && o.field === field && (o.raw ?? c.spokenText) === example.ro));
    assert.equal(clip?.pace, "normal", field);
    assert.equal(clip?.spokenText, text, field);
    await checkSpokenAnswer(b, text, i);
  }
  for (const { left, right } of chapter.contrasts.slice(4)) {
    for (const example of [left, right]) {
      const view = elements(LessonExample({ example }));
      assert.equal(view.find(e => e.type === RomanianText)?.props.children, example.ro);
      assert.ok(!view.some(e => e.type === SayButton), example.ro);
    }
  }
  assert.deepEqual(b.errors, []);
});

test("пробник перепроверяет таймер и лимит при ожидании голоса, разрешённый второй запуск доигрывает", async t => {
  const { default: ExamLab } = await import("../app/components/ExamLab.tsx");
  const { RomanianAudio } = await import("../app/components/StudyStudio.tsx");
  const { fullExamPapers, fullExamProfile } = await import("../lib/course/exams.ts");
  const b = browser(t, "missing");
  const paper = fullExamPapers[0];
  const blockId = paper.listening[0].id;
  const startedAt = new Date().toISOString();
  const session = {
    id: "timed", mode: "timed", paper, profile: fullExamProfile, partIndex: 0, startedAt, partStartedAt: startedAt,
    answers: {}, results: {}, reviews: [], listens: { [blockId]: 1 },
  };
  const sent: unknown[] = [];
  const learning = {
    snapshot: { exams: { timed: session } },
    send(kind: string, payload: unknown) {
      sent.push({ kind, payload });
      session.listens[blockId]++;
    },
  };
  const view = mount().render(ExamLab, { id: session.id, learning, navigate() {} });
  const attempt = mount(), section = mount(), player = mount();
  t.after(() => player.unmount());
  const render = () => {
    const part = elements(attempt.render(view.type, view.props)).find(e => e.props.part === "listening")!;
    const audio = elements(section.render(part.type, part.props)).find(e => e.type === RomanianAudio)!;
    const controls = elements(player.render(audio.type, audio.props));
    player.commit();
    return controls.find(e => e.type === "button")!.props;
  };
  const click = () => (render().onClick as () => void)();
  const ready = () => {
    b.voices.push(voice);
    b.synth.dispatchEvent(new Event("voiceschanged"));
  };
  render();
  const listener = t.mock.method(b.synth, "addEventListener");
  click();
  await until(() => listener.mock.callCount() === 1);
  session.listens[blockId] = 2;
  render();
  ready();
  await setImmediate();
  assert.equal(b.spoken.length, 0);
  assert.deepEqual(sent, []);

  session.listens[blockId] = 1;
  b.voices.length = 0;
  click();
  await until(() => listener.mock.callCount() === 2);
  const clock = t.mock.method(Date, "now", () => Date.parse(startedAt) + 3600000);
  ready();
  await setImmediate();
  clock.mock.restore();
  assert.equal(b.spoken.length, 0);
  assert.deepEqual(sent, []);

  b.synth.speak = u => b.spoken.push(u);
  click();
  await until(() => b.spoken.length === 1);
  assert.deepEqual(sent, []);
  b.spoken[0].onstart?.();
  assert.equal(render().disabled, true);
  b.spoken[0].onend?.();
  await until(() => b.spoken.length === 2);
  b.spoken[1].onstart?.();
  assert.equal(b.synth.cancel.mock.callCount(), 0);
  assert.deepEqual(sent, [{ kind: "exam", payload: { sessionId: session.id, action: "listen", blockId } }]);
});

test("без интернета реплику и весь разговор дочитывает голос из Windows, выбор голоса возвращает прежний", async t => {
  const b = browser(t, "missing");
  const alina = { ...voice, name: "Alina", voiceURI: "alina", localService: false };
  const emil = { ...voice, name: "Emil", voiceURI: "emil", localService: false };
  b.voices.push(alina, emil, voice);
  b.synth.speak = u => {
    b.spoken.push(u);
    queueMicrotask(() => {
      if (!u.voice?.localService) return u.onerror?.({ error: "network" });
      u.onstart?.();
      u.onend?.();
    });
  };
  const dialog = { ...b.attempt, cues: studioCues("G.A1.02.main", "Dan: Bună!\nAna: Bună seara!") };
  playCourseAudio(dialog);
  await until(() => b.attempt.onComplete.mock.callCount() === 1);
  const names = () => b.spoken.map(u => u.voice?.name);
  assert.deepEqual(names(), ["Emil", "Emil", "Andrei", "Andrei"]);
  assert.deepEqual(b.errors, []);
  assert.equal(b.attempt.onPlay.mock.callCount(), 1);
  // The next lines do not wait for the network again.
  playCourseAudio({ ...b.attempt, role: 0 });
  await until(() => b.attempt.onComplete.mock.callCount() === 2);
  assert.deepEqual(names().slice(4), ["Andrei"]);
  preferVoice("alina");
  playCourseAudio(b.attempt);
  await until(() => b.attempt.onComplete.mock.callCount() === 3);
  assert.deepEqual(names().slice(5), ["Alina", "Alina", "Andrei"]);
});

test("совет проверить интернет виден только при сбое онлайн-голоса", async t => {
  for (const localService of [true, false]) {
    const b = browser(t, "missing");
    b.voices.push({ ...voice, localService });
    b.synth.speak = u => { b.spoken.push(u); queueMicrotask(() => u.onerror?.({ error: "synthesis-failed" })); };
    playCourseAudio(b.attempt);
    await until(() => b.errors.length === 1);
    assert.match(b.errors[0], /Голос не ответил/);
    assert.equal(/интернет/.test(b.errors[0]), !localService);
    assert.equal(b.spoken.length, 2);
  }
});
