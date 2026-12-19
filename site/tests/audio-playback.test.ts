import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import {
  playCourseAudio, preferVoice, selectVoice, stopCourseAudio,
} from "../lib/course/audio-playback.ts";
import { clipUrl, lookupKey, type CourseCue } from "../lib/course/audio-manifest.ts";
import { sha } from "../scripts/build-audio-manifest.mjs";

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

type Mode = "ok" | "404" | "mime" | "corrupt" | "decode" | "blocked" | "missing";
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

test("смена кнопки, уход со страницы, поздние события и отказ onPlay", async t => {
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
  playCourseAudio({ ...b.attempt, onPlay: () => false });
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
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
});

test("частичный звук не дублируется браузером и не засчитывается", async t => {
  const b = browser(t, "ok");
  b.voices.push(voice);
  playCourseAudio(b.attempt);
  await until(() => b.media.length === 1);
  b.media[0].onerror?.();
  await until(() => b.errors.length === 1);
  assert.match(b.errors[0], /Повтори/);
  assert.equal(b.spoken.length, 0);
  assert.equal(b.attempt.onComplete.mock.callCount(), 0);
});
