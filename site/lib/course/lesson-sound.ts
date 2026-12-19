import {useEffect, useState} from 'react';
import {isRomanian} from './audio-playback.ts';

export function hasRomanianVoice(): boolean {
  try {
    return typeof window !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'
      && !!window.speechSynthesis?.getVoices().some(isRomanian);
  } catch {
    return false;
  }
}

export function useRomanianVoice(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const update = () => setAvailable(hasRomanianVoice());
    const synth = window.speechSynthesis;
    synth?.addEventListener('voiceschanged', update);
    update();
    return () => synth?.removeEventListener('voiceschanged', update);
  }, []);
  return available;
}

const soundKey = 'romlang.lesson.sound';
let sessionSetting: boolean | undefined;

export function soundEnabled() {
  try {
    return sessionSetting ?? (window.localStorage.getItem(soundKey) !== 'off');
  } catch {
    return sessionSetting ?? true;
  }
}

export function toggleSound() {
  sessionSetting = !soundEnabled();
  try {
    window.localStorage.setItem(soundKey, sessionSetting ? 'on' : 'off');
  } catch {
    // В закрытом режиме настройка действует до перезагрузки.
  }
  window.dispatchEvent(new Event(soundKey));
}

export function watchSound(update: () => void) {
  function storage(event: StorageEvent) {
    if (event.key !== null && event.key !== soundKey) return;
    sessionSetting = undefined;
    update();
  }
  window.addEventListener(soundKey, update);
  window.addEventListener('storage', storage);
  update();
  return () => {
    window.removeEventListener(soundKey, update);
    window.removeEventListener('storage', storage);
  };
}

export function isReplayKey(event: KeyboardEvent) {
  return event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey
    && !event.repeat && !event.defaultPrevented && !event.isComposing
    && (event.code === 'Space' || event.key === ' ');
}

let context: AudioContext | undefined;
export function playSignal(correct: boolean) {
  try {
    if (!context || context.state === 'closed') context = new window.AudioContext();
    const audio = context;
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const start = audio.currentTime;
    tone.frequency.setValueAtTime(correct ? 523 : 330, start);
    tone.frequency.setValueAtTime(correct ? 784 : 247, start + 0.075);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.035, start + 0.012);
    gain.gain.linearRampToValueAtTime(0, start + 0.18);
    tone.connect(gain);
    gain.connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.18);
    return () => gain.disconnect();
  } catch {
    // Проверка и чтение ответа доступны и без Web Audio.
    return undefined;
  }
}
