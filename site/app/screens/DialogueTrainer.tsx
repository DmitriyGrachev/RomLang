'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy, Mic, Play, X } from 'lucide-react';
import type { Learning } from '../components/useLearning';
import { WordTap } from '../ds/WordTap';
import { useLessonSound } from './lesson-audio';
import { playCourseAudio, stopCourseAudio } from '../../lib/course/audio-playback';
import { hidePartnerText, speakerVoices } from '../../lib/course/talk-resources';
import { useRomanianVoice } from '../../lib/course/lesson-sound';
import {
  dialogueTurns, missingLine, resumeStep, talkPrompt, type Dialogue, type TalkStep,
} from '../../lib/course/dialogues';

export function ChatTask({ dialogue, level }: { dialogue: Dialogue; level?: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const prompt = talkPrompt(dialogue, level);
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }
  return <div className="rl-talk-gpt">
    <p><b>Хочешь без сценария?</b> Скопируй задание и поговори голосом в ChatGPT. Он сыграет вторую роль и поправит тебя в конце.</p>
    <button className="rl-talk-second" onClick={copy}><Copy size={18}/>Поговорить с ChatGPT</button>
    {status === 'copied' && <p role="status">Текст скопирован. Вставь его в ChatGPT и включи голосовой режим.</p>}
    {status === 'manual' && <label>Скопируй текст вручную
      <textarea readOnly rows={7} onFocus={e => e.currentTarget.select()} value={prompt}/>
    </label>}
  </div>;
}

function ListenCheck({ dialogue, next }: { dialogue: Dialogue; next: () => void }) {
  const [answers, setAnswers] = useState<Record<number, boolean>>({});
  const [choice, setChoice] = useState('');
  const gap = missingLine(dialogue);
  return <div className="rl-talk-panel">
    <b>Верно или неверно? Это для себя, без оценки.</b>
    {dialogue.checks.map(({ ru, ok }, i) => <fieldset key={i}>
      <legend>{ru}</legend>
      <div className="rl-talk-row">{[true, false].map(value =>
        <button key={String(value)} className="rl-talk-second" aria-pressed={answers[i] === value}
          onClick={() => setAnswers({ ...answers, [i]: value })}>{value ? 'Верно' : 'Неверно'}</button>)}
        <span role="status">{i in answers && (answers[i] === ok ? 'Да, всё так!' : 'Послушай ещё раз.')}</span>
      </div>
    </fieldset>)}
    {gap && <details>
      <summary>Какой реплики не хватает?</summary>
      <p lang="ro">{dialogue.lines[gap.at - 1].ro} … {dialogue.lines[gap.at + 1].ro}</p>
      <div className="rl-talk-row">{gap.choices.map(ro =>
        <button key={ro} lang="ro" className="rl-talk-second" aria-pressed={choice === ro}
          onClick={() => setChoice(ro)}>{ro}</button>)}</div>
      <p role="status">{choice && (choice === gap.answer ? 'Именно так звучало в разговоре!' : 'В разговоре звучало иначе. Попробуй ещё раз.')}</p>
    </details>}
    <button className="rl-talk-second" disabled={!dialogue.checks.every((_, i) => i in answers)}
      onClick={next}>Дальше · Повторяй</button>
  </div>;
}

// A turn owns its microphone, temporary URL and player. Leaving it also invalidates
// outstanding permission requests, which browsers do not let us cancel.
function useTurnRecording() {
  const [phase, setPhase] = useState<'idle' | 'asking' | 'recording' | 'review'>('idle');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const player = useRef<HTMLAudioElement>(null);
  const cleanup = useRef<() => void>(() => {});
  const finish = useRef<() => void>(() => {});
  useEffect(() => {
    const leave = () => {
      cleanup.current();
      setPhase('idle');
      setUrl('');
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      cleanup.current();
    };
  }, []);

  function reset() {
    cleanup.current();
    setUrl('');
    setError('');
    setPhase('idle');
  }

  async function start() {
    reset();
    stopCourseAudio();
    setPhase('asking');
    let active = true;
    let stream: MediaStream | undefined;
    let recorder: MediaRecorder | undefined;
    let timer: number | undefined;
    let localUrl = '';
    const stop = () => {
      window.clearTimeout(timer);
      if (recorder?.state === 'recording') recorder.stop();
      stream?.getTracks().forEach(track => track.stop());
    };
    cleanup.current = () => {
      active = false;
      stop();
      player.current?.pause();
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
    finish.current = stop;
    const fallback = () => {
      if (!active) return;
      cleanup.current();
      setError('Запись недоступна. Скажи вслух и сравни с образцом.');
      setPhase('review');
    };
    try {
      if (typeof MediaRecorder === 'undefined') return fallback();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active) return stop();
      const chunks: Blob[] = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = e => { if (active && e.data.size) chunks.push(e.data); };
      recorder.onerror = fallback;
      recorder.onstop = () => {
        if (!active) return;
        stop();
        if (!chunks.length) return fallback();
        localUrl = URL.createObjectURL(new Blob(chunks, { type: recorder?.mimeType }));
        setUrl(localUrl);
        setPhase('review');
      };
      recorder.start();
      setPhase('recording');
      timer = window.setTimeout(stop, 30000);
    } catch {
      fallback();
    }
  }
  return {
    phase, url, player, error, start, reset, finish: () => finish.current(),
    skip: () => { reset(); setPhase('review'); },
    replay: () => {
      stopCourseAudio();
      const audio = player.current;
      if (!audio) return;
      audio.currentTime = 0;
      void audio.play().catch(() => setError('Запись не звучит. Попробуй ещё раз или продолжи без записи.'));
    },
  };
}

type TurnProps = {
  dialogue: Dialogue;
  learning: Learning;
  step: TalkStep;
  index: number;
  previous: number;
  next: () => void;
  retry: () => void;
};

function Turn({ dialogue: d, learning, step, index, previous, next, retry }: TurnProps) {
  const sound = useLessonSound();
  const voice = useRomanianVoice();
  const mic = useTurnRecording();
  const [shown, setShown] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failure, setFailure] = useState('');
  const busy = mic.phase === 'recording' || mic.phase === 'asking';
  const review = mic.phase === 'review';
  const line = d.lines[index];
  const voices = speakerVoices([d.partner.name, d.you]);
  const role = (i: number) => voices.get(d.lines[i].who);
  const end = step === 1 ? d.lines.length : index + 1;
  const play = (i: number, slow = false) => {
    mic.player.current?.pause();
    setFailure('');
    sound.play(d.lines[i].ro, slow, role(i));
  };

  function sequence(i: number, automatic = false) {
    playCourseAudio({
      cues: [{ text: d.lines[i].ro }], browserOnly: true, role: role(i), rate: 0.9, automatic,
      onFallback: message => setFailure(message),
      onStop: () => setPlaying(false),
      onComplete: () => { if (i + 1 < end) sequence(i + 1, automatic); },
    });
    setPlaying(true);
  }

  useEffect(() => {
    if (sound.enabled) {
      if (step === 1) sequence(0, true);
      else if (step === 2) sound.play(line.ro, false, role(index));
      else if (previous + 1 < index) {
        playCourseAudio({
          cues: d.lines.slice(previous + 1, index).map(l => ({ text: l.ro })),
          browserOnly: true, role: role(previous + 1), rate: 0.9, automatic: true,
          onFallback: message => setFailure(message),
        });
      }
    }
    return stopCourseAudio;
    // The keyed turn starts once. Changes to sound settings must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const audioOnly = hidePartnerText(step, shown, review, voice && !failure && !sound.message);
  const words = (ro: string) => <span lang="ro"><WordTap text={ro} learning={learning} chapterId={d.chapterId}/></span>;
  return <>
    <div className="rl-talk-chat">
      {d.lines.slice(step === 1 ? 0 : Math.max(0, Math.min(index - 2, previous + 1)), end).map((item, n, visible) => {
        const i = end - visible.length + n;
        const active = step !== 1 && i === index;
        const hidden = step >= 3 && active && !shown && !review;
        return <div key={i} className="rl-talk-msg" data-me={item.who === d.you} data-active={active}>
          {!hidden && <button className="rl-talk-say" disabled={busy} aria-label={`Послушать · ${item.who}`}
            onClick={() => play(i)}><Play size={14} fill="currentColor"/></button>}
          <div className="rl-talk-text">
            {hidden ? step === 3 ? <b>{item.cue || item.ru}</b> : 'Твоя очередь.'
              : !active && audioOnly ? <small>{item.who} · только звук</small>
              : <>{words(item.ro)}{step < 4 && <small>{item.ru}</small>}</>}
          </div>
        </div>;
      })}
    </div>
    {(!voice || failure || sound.message) && <p role="status">{failure || sound.message || 'Если голос недоступен, читай реплики вслух.'}</p>}
    {step === 1 ? <>
      <div className="rl-talk-actions">
        <button className="rl-talk-primary" onClick={() => {
          if (playing) stopCourseAudio();
          else { setFailure(''); sequence(0); }
        }}><Play size={18}/>{playing ? 'Остановить' : 'Послушать всё'}</button>
      </div>
      <ListenCheck dialogue={d} next={next}/>
    </> : review ? <div className="rl-talk-panel">
      {mic.error && <p role="status">{mic.error}</p>}
      {mic.url && <div className="rl-talk-row">
        <audio ref={mic.player} src={mic.url}/>
        <button className="rl-talk-say" aria-label="Послушать запись" onClick={mic.replay}><Play size={14}/></button>
        <b>Твоя запись</b>
      </div>}
      <div className="rl-talk-row">
        <button className="rl-talk-say" aria-label="Послушать образец" onClick={() => play(index)}><Play size={14}/></button>
        <b>Образец</b>{words(line.ro)}
        <button onClick={() => play(index, true)}>Медленнее</button>
      </div>
      <div className="rl-talk-row">
        <button className="rl-talk-primary" onClick={next}>Получилось</button>
        <button className="rl-talk-second" onClick={() => {
          mic.reset(); setShown(false); retry(); if (step === 2 && sound.enabled) play(index);
        }}>Ещё раз</button>
      </div>
    </div> : <>
      <div className="rl-talk-actions">
        <button className="rl-talk-primary" disabled={mic.phase === 'asking'}
          onClick={busy ? mic.finish : mic.start}><Mic size={20}/>
          {busy ? mic.phase === 'asking' ? 'Ждём разрешения' : 'Остановить запись' : step === 2 ? 'Повторить' : 'Сказать'}
        </button>
        {!busy && step > 2 && <button className="rl-talk-second" onClick={() => setShown(!shown)}>
          {shown ? 'Скрыть ответ' : 'Показать ответ'}
        </button>}
        <button onClick={mic.skip}>Сказать без записи</button>
      </div>
      <p className="rl-talk-note">Запись остаётся во вкладке до следующей реплики. Никуда её не отправляем.</p>
    </>}
  </>;
}

const steps = [1, 2, 3, 4] as const;
const labels = ['Слушай', 'Повторяй', 'Отвечай', 'Без текста'];
const hints = [
  'Послушай весь разговор. Текст и перевод на экране.',
  'Повтори каждую реплику за диктором.',
  'Отвечай по русской подсказке.',
  'Только звук. Отвечай своими словами.',
];

type TrainerProps = {
  dialogue: Dialogue;
  level?: string;
  learning: Learning;
  close: () => void;
  after: React.ReactNode;
};

export function DialogueTrainer({ dialogue: d, learning, level, close, after }: TrainerProps) {
  const [step, setStep] = useState(() => resumeStep(learning.snapshot, d.id));
  const [turn, setTurn] = useState(0);
  const [error, setError] = useState('');
  const sound = useLessonSound();
  const voices = speakerVoices([d.partner.name, d.you]);
  const turns = dialogueTurns(d, step);
  const last = turns[turns.length - 1];
  const closing = step >= 3 ? d.lines.slice(last + 1) : [];
  const done = turn === turns.length;
  const heading = useRef<HTMLHeadingElement>(null);

  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabs.current;
    const selected = row?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    if (row && selected && row.scrollWidth > row.clientWidth) {
      row.scrollLeft = selected.offsetLeft - (row.clientWidth - selected.offsetWidth) / 2;
    }
  }, [step]);

  function select(value: TalkStep) {
    sound.stop();
    setError('');
    setTurn(0);
    setStep(value);
    heading.current?.focus();
  }

  function record(ok: boolean, selected = step) {
    if (learning.accountScope === null && learning.status === 'signin') return true;
    try {
      learning.send('dialogue', { dialogueId: d.id, chapterId: d.chapterId, step: selected, ok });
      setError('');
      return true;
    } catch {
      setError('Не удалось сохранить шаг. Проверь вход в аккаунт и попробуй ещё раз.');
      return false;
    }
  }

  function next() {
    if (turn + 1 < turns.length && step !== 1) {
      setTurn(turn + 1);
      return;
    }
    if (!record(true)) return;
    if (step < 4 && !closing.length) select((step + 1) as TalkStep);
    else setTurn(turns.length);
  }

  useEffect(() => {
    if (!done || !closing.length || !sound.enabled) return;
    return playCourseAudio({
      cues: closing.map(l => ({ text: l.ro })), role: voices.get(d.partner.name), rate: 0.9, browserOnly: true,
      automatic: true, onFallback: () => {},
    });
  }, [done, d, step, sound.enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  return <section className="rl-talk">
    <div className="rl-talk-top">
      <button aria-label="Закрыть разговор" onClick={close}><X/></button>
      <span>{d.chapterId.startsWith('T.') ? 'Разговор по теме' : 'Разговор к уроку ' + d.chapterId.slice(2)} · {d.title}</span>
      <button aria-pressed={sound.enabled} onClick={sound.toggle}>Звук {sound.enabled ? 'вкл.' : 'выкл.'}</button>
    </div>
    <h1 ref={heading} tabIndex={-1}>Ты — {d.you}</h1>
    {learning.accountScope === null && learning.status === 'signin' &&
      <p className="rl-talk-sub">Без входа шаги разговора не сохранятся.</p>}
    <p>{d.scene}</p>
    <p className="rl-talk-sub">{hints[step - 1]}</p>
    <div ref={tabs} className="rl-talk-tabs" role="group" aria-label="Шаги разговора">
      {steps.map(n => <button key={n} aria-pressed={step === n} onClick={() => {
        if (n !== step && record(false, n)) select(n);
      }}>
        {n}. {labels[n - 1]}</button>)}
    </div>
    {error && <p role="alert">{error}</p>}
    {done ? <div className="rl-talk-panel">
      {closing.map((l, i) => <div key={i} className="rl-talk-row">
        <button className="rl-talk-say" aria-label="Послушать ответ" onClick={() => sound.play(l.ro, false, voices.get(l.who))}><Play size={14}/></button>
        {step === 4 ? <details><summary>Показать ответ</summary><WordTap text={l.ro} chapterId={d.chapterId} learning={learning}/></details>
          : <WordTap text={l.ro} chapterId={d.chapterId} learning={learning}/>}
      </div>)}
      {step === 4 ? <><b role="status">Ты прошёл разговор вслух!</b>{after}</>
        : <button className="rl-talk-primary" onClick={() => select(4)}>Дальше · Без текста</button>}
    </div> : <Turn key={step + '-' + turn} learning={learning} dialogue={d} step={step}
      index={turns[turn]} previous={turns[turn - 1] ?? -1} next={next} retry={() => record(false)}/>}
    <ChatTask dialogue={d} level={level}/>
  </section>;
}
