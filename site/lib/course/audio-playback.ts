import {
  audioMime, audioRoot, clipUrl, courseSpeech, isReadyClip, lookupKey, normalizeSpeech, paceRate,
  type CourseCue, type ReadyClip,
} from "./audio-manifest.ts";

const missingVoice = "Румынский голос недоступен. Попробуй Edge. Если голоса нет и там, добавь румынский голос Andrei в параметрах речи Windows и перезапусти браузер.";
// Голос есть, но реплика не прозвучала: Edge озвучивает её через интернет.
const dropped = "Голос не ответил. Проверь интернет и нажми «Послушать» ещё раз.";
const silent = "Голос не отвечает. Проверь интернет и попробуй позже.";
// Голос из Windows работает без интернета, поэтому совет про сеть не поможет.
const localFailure = "Голос не ответил. Нажми «Послушать» ещё раз. Если не поможет, перезапусти браузер.";
const retry = "Браузер заблокировал звук. Нажми «Послушать» ещё раз.";
const interrupted = "Звук прервался. Повтори реплику.";
const unsuitable = "Для этого фрагмента нет образца произношения.";

export const isRomanian = ({ lang }: { lang: string }) => /^ro(?:[-_]|$)/i.test(lang);

let preferred = "";
// После сбоя онлайн-голоса пару минут читает голос из Windows. Выбор ученика это отменяет.
const offlineMs = 2 * 60_000;
let offlineUntil = 0;

export function preferVoice(uri: string) {
  preferred = uri;
  offlineUntil = 0;
}

export function selectVoice(voices: readonly SpeechSynthesisVoice[]) {
  const ro = voices.filter(isRomanian);
  return ro.find(v => v.voiceURI === preferred) ?? ro.find(v => /^ro[-_]RO$/i.test(v.lang)) ?? ro[0];
}

export function roleVoice(voices: readonly SpeechSynthesisVoice[], role: number) {
  const ro = voices.filter(isRomanian);
  const first = ro.find(v => /Alina/i.test(v.name)) ?? selectVoice(ro);
  const second = ro.find(v => v !== first && /Emil/i.test(v.name))
    ?? ro.find(v => v.name !== first?.name)
    ?? ro.find(v => v.voiceURI !== first?.voiceURI);
  return role % 2 && second ? second : first;
}

function chooseVoice(voices: readonly SpeechSynthesisVoice[], role?: number) {
  const local = Date.now() < offlineUntil ? voices.filter(v => v.localService && isRomanian(v)) : [];
  const usable = local.length ? local : voices;
  return role === undefined ? selectVoice(usable) : roleVoice(usable, role);
}

function waitForVoice(synth: SpeechSynthesis, signal: AbortSignal, role?: number, timeout = 2000) {
  const choose = () => {
    try {
      return chooseVoice(synth.getVoices(), role);
    } catch {
      return undefined;
    }
  };
  const current = choose();
  if (current) return Promise.resolve(current);
  return new Promise<SpeechSynthesisVoice | undefined>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      synth.removeEventListener("voiceschanged", changed);
      signal.removeEventListener("abort", finish);
      resolve(signal.aborted ? undefined : choose());
    };
    const changed = () => { if (choose()) finish(); };
    const timer = setTimeout(finish, timeout);
    signal.addEventListener("abort", finish, { once: true });
    synth.addEventListener("voiceschanged", changed);
    changed();
  });
}

async function digest(bytes: ArrayBuffer) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
}

async function readStatic(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    mode: "same-origin", redirect: "error",
  });
  if (!response.ok) throw new Error("Нет файла");
  return response;
}

type Prepared = { clip: ReadyClip; data: Blob };
let prefixes: string[] | undefined;

async function prepare(cue: CourseCue, signal: AbortSignal): Promise<Prepared | undefined> {
  try {
    if (!new Audio().canPlayType('audio/ogg; codecs="opus"')) return;
    if (!prefixes) {
      const index = await (await readStatic(audioRoot + "/index.json", signal)).json() as { shards?: string[] };
      if (!Array.isArray(index.shards)) return;
      prefixes = index.shards;
    }
    if (!prefixes.length) return;
    const hash = await digest(new TextEncoder().encode(normalizeSpeech(cue.text)).buffer);
    const prefix = hash.slice(0, 2);
    if (!prefixes.includes(prefix)) return;
    const responseIndex = await readStatic(audioRoot + "/index/" + prefix + ".json", signal);
    const shard = await responseIndex.json() as Record<string, ReadyClip>;
    const clip = shard[lookupKey(hash, cue.pace)];
    if (!isReadyClip(clip)) return;
    const response = await readStatic(clipUrl(clip.key), signal);
    if (response.headers.get("content-type")?.split(";")[0] !== audioMime) return;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== clip.bytes || await digest(bytes) !== clip.fileSha256) return;
    return { clip, data: new Blob([bytes], { type: audioMime }) };
  } catch {
    // Даже при недоступности статики можно слушать голос браузера.
    return;
  }
}

type PlayOptions = {
  cues: CourseCue[];
  rate: number;
  canPlay?: () => boolean;
  // Только первый playing/onstart за весь запуск. При отказе записи остановить звук.
  onPlay?: () => boolean | void;
  onSource?: (source: string) => void;
  onFallback: (message: string, index: number) => void;
  onComplete?: () => void;
  onStop?: () => void;
  from?: number;
  role?: number;
  browserOnly?: boolean;
  automatic?: boolean;
};

type Attempt = {
  signal: AbortSignal;
  start: (source: string) => void;
  rate: number;
};

function playFile({ clip, data }: Prepared, { signal, start, rate }: Attempt) {
  let audio: HTMLAudioElement;
  let url: string;
  try {
    audio = new Audio();
    url = URL.createObjectURL(data);
  } catch {
    return false;
  }
  return new Promise<boolean>((resolve, reject) => {
    let started = false;
    let finished = false;
    function finish(reason?: string) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      audio.onended = audio.onerror = audio.onplaying = null;
      audio.pause();
      URL.revokeObjectURL(url);
      if (reason) reject(reason);
      else resolve(started && !signal.aborted);
    }
    const cancel = () => finish();
    const failed = () => finish(started ? interrupted : undefined);
    let timer = setTimeout(failed, 5000);
    signal.addEventListener("abort", cancel, { once: true });
    audio.onplaying = () => {
      if (finished || started) return;
      started = true;
      clearTimeout(timer);
      timer = setTimeout(failed, clip.durationMs / rate + 10000);
      start("Файл · " + clip.voice);
    };
    audio.onended = cancel;
    audio.onerror = failed;
    try {
      audio.src = url;
      audio.preservesPitch = true;
      audio.playbackRate = rate;
      audio.play().catch(error => {
        if (error?.name === "NotAllowedError") finish(retry);
        else failed();
      });
    } catch {
      failed();
    }
  });
}

function speakSentence(text: string, voice: SpeechSynthesisVoice, { signal, start, rate }: Attempt) {
  return new Promise<void>((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang;
    utterance.voice = voice;
    utterance.rate = rate;
    let started = false;
    let finished = false;
    function finish(reason?: string) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      utterance.onend = utterance.onerror = utterance.onstart = null;
      if (reason) reject(reason);
      else resolve();
    }
    const cancel = () => {
      finish();
      window.speechSynthesis.cancel();
    };
    const timer = setTimeout(() => {
      finish(started ? interrupted : silent);
      window.speechSynthesis.cancel();
    }, 12000 + text.length * 250 / rate);
    signal.addEventListener("abort", cancel, { once: true });
    utterance.onstart = () => {
      if (finished || started) return;
      started = true;
      start("Браузер · " + voice.name + " · " + voice.lang + (voice.localService ? " · локально" : " · онлайн"));
    };
    utterance.onend = () => finish(started ? undefined : dropped);
    utterance.onerror = e => finish(e.error === "not-allowed" ? retry : started ? interrupted
      : /^(?:voice|language)-unavailable$/.test(e.error) ? missingVoice : dropped);
    try {
      window.speechSynthesis.speak(utterance);
    } catch (error) {
      finish(error instanceof Error && error.name === "NotAllowedError" ? retry : dropped);
    }
  });
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** A line sent right after another one was stopped can get lost. Say it once more before reporting a failure. */
async function speakReliably(text: string, voice: SpeechSynthesisVoice, attempt: Attempt) {
  try {
    await speakSentence(text, voice, attempt);
  } catch (reason) {
    if (reason !== dropped) throw reason;
    await pause(300);
    if (!attempt.signal.aborted) await speakSentence(text, voice, attempt);
  }
}

async function browserVoice(signal: AbortSignal, options: PlayOptions, role?: number) {
  const synth = window.speechSynthesis;
  const voice = synth && await waitForVoice(synth, signal, role, options.browserOnly ? 5000 : 2000);
  if (!voice) throw missingVoice;
  return voice;
}

function offlineVoice(role?: number) {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.some(v => v.localService && isRomanian(v))) return;
  offlineUntil = Date.now() + offlineMs;
  return chooseVoice(voices, role);
}

async function speakCue(cue: CourseCue, attempt: Attempt, voice: SpeechSynthesisVoice, role?: number) {
  const rate = attempt.rate * paceRate(cue.pace);
  const sentences = cue.text.split(/(?<=[.!?])\s+/u);
  for (let i = 0; i < sentences.length && !attempt.signal.aborted;) {
    try {
      await speakReliably(sentences[i], voice, { ...attempt, rate });
      i++;
    } catch (reason) {
      if (reason !== dropped && reason !== silent) throw reason;
      if (voice.localService) throw localFailure;
      const local = offlineVoice(role);
      if (!local) throw reason;
      voice = local;
    }
  }
}

let active: AbortController | undefined;
export function stopCourseAudio() {
  active?.abort();
}

// Один владелец звука для всех экранов. Очистка старой кнопки не остановит новую.
export function playCourseAudio(options: PlayOptions) {
  stopCourseAudio();
  const controller = new AbortController();
  const { signal } = controller;
  active = controller;
  const cancel = () => controller.abort();
  signal.addEventListener("abort", () => {
    if (active === controller) active = undefined;
    window.removeEventListener("pagehide", cancel);
    options.onStop?.();
  }, { once: true });
  window.addEventListener("pagehide", cancel);

  async function run() {
    let index = options.from ?? 0;
    try {
      const cues = options.cues.map(cue => ({ ...cue, text: courseSpeech(cue.text) ?? "" }));
      if (signal.aborted) return;
      if (!cues[index] || cues.some(cue => !cue.text)) throw unsuitable;
      let started = false;
      const allowed = () => !signal.aborted && (started || options.canPlay?.() !== false);
      let next: ReturnType<typeof prepare> | undefined;
      for (; index < cues.length; index++) {
        const cue = cues[index];
        const file = options.browserOnly ? undefined : await (next ?? prepare(cue, signal));
        if (!allowed()) return;
        next = undefined;
        const start = (source: string) => {
          if (!started) {
            if (!allowed() || options.onPlay?.() === false) return cancel();
            started = true;
          }
          if (signal.aborted) return;
          const speed = String(options.rate).replace(".", ",") + "×";
          options.onSource?.("Синтез речи · " + source + " · " + speed);
          const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
          if (!options.browserOnly && !next && cues[index + 1] && !connection?.saveData) next = prepare(cues[index + 1], signal);
        };
        const attempt = { signal, start, rate: options.rate };
        const played = file && await playFile(file, attempt);
        if (signal.aborted) return;
        if (!played) {
          const role = cue.role ?? options.role;
          const voice = await browserVoice(signal, options, role);
          if (!allowed()) return;
          await speakCue(cue, attempt, voice, role);
        }
        if (signal.aborted) return;
      }
      options.onComplete?.();
    } catch (error) {
      if (!signal.aborted && !(options.automatic && error === retry)) options.onFallback(typeof error === "string" ? error : missingVoice, index);
    } finally {
      cancel();
    }
  }
  void run();
  return cancel;
}
