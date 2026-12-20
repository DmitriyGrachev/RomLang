'use client';

import {Fragment, useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, Check, ChevronRight, BookOpen, MessageCircle, Volume2, VolumeX} from 'lucide-react';
import {browserLocalStorage} from '../../lib/course/backup.ts';
import {bookLevels, workbookLevel} from '../../lib/course/workbook-index.ts';
import {preferredRoute} from '../../lib/course/learner-path.ts';
import {workbookRows, searchWorkbook} from '../../lib/course/view-data/workbook.ts';
import {taskCount} from '../../lib/course/view-data/path.ts';
import {
  bookPlace, checkWorkbook, loadWorkbook, newRound, saveBookPlace, workbookOptions,
  type BookPlace, type BookSave, type Line, type Mark, type WorkbookLesson, type WorkbookTask,
} from '../../lib/course/workbook.ts';
import type {Navigate} from '../components/CourseApp';
import type {Learning} from '../components/useLearning';
import {Button} from '../ds/Button.tsx';
import {ChoiceOptions} from '../ds/ChoiceOptions.tsx';
import {ProgressSegments} from '../ds/ProgressSegments.tsx';
import {SayButton} from '../ds/SayButton.tsx';
import {TypedAnswer} from '../ds/TypedAnswer.tsx';
import {WordBank} from '../ds/WordBank.tsx';
import {WordTap} from '../ds/WordTap.tsx';
import {LessonAudio, useLessonSound} from './lesson-audio.tsx';
import './word-tap.css';
import './lesson-audio.css';
import './workbook.css';

type Props = {id?: string; learning: Learning; navigate: Navigate};
type LessonProps = {lesson: WorkbookLesson; learning: Learning};

function Phrase({lesson, learning, line}: LessonProps & {line: Line}) {
  const [message, setMessage] = useState('');
  return <div className="rl-wb-line">
    <SayButton text={line.ro} label={'Послушать фразу «' + line.ro + '»'}
      onPlay={() => setMessage('')} onFallback={setMessage} />
    <div><span lang="ro"><WordTap text={line.ro} chapterId={lesson.chapter} learning={learning} meanings={lesson.words} /></span>
      <p>{line.ru}</p></div>
    {message && <small role="status">{message}</small>}
  </div>;
}

function backToPath(navigate: Navigate, level: string) {
  if (history.state?.from?.page === 'course') history.back();
  else navigate('course', level);
}

export default function Workbook({id, learning, navigate}: Props) {
  const level = workbookLevel(id);
  const [lessons, setLessons] = useState<WorkbookLesson[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!level) return;
    let active = true;
    loadWorkbook(level).then(items => {
      if (active) setLessons(items);
    }, () => {
      if (active) setFailed(true);
    });
    return () => {active = false;};
  }, [level, attempt]);

  if (!level) return <section className="rl-ds rl-wb">
    <h1>Урок не найден</h1>
    <Button onClick={() => navigate('workbook', 'A0', {replace: true})}>Открыть тетрадь</Button>
  </section>;
  if (failed) return <section className="rl-ds rl-wb">
    <p role="alert">Тетрадь не загрузилась.</p>
    <Button onClick={() => {setFailed(false); setAttempt(value => value + 1);}}>Попробовать ещё раз</Button>
    <Button onClick={() => backToPath(navigate, level)}>К пути</Button>
  </section>;
  if (!lessons) return <p role="status">Открываем тетрадь {level}…</p>;
  const rows = workbookRows(lessons, preferredRoute(learning.snapshot.preferences));
  const index = rows.findIndex(row => row.lesson.id === id);
  if (index >= 0) return <Practice {...{learning, navigate}} row={rows[index]} following={rows[index + 1]?.lesson} />;
  return <Contents {...{learning, navigate, rows, level}} />;
}

type Row = ReturnType<typeof workbookRows>[number];

function Contents({rows, learning, navigate, level}: Props & {rows: Row[]; level: WorkbookLesson['level']}) {
  const [query, setQuery] = useState('');
  const [ongoing, setOngoing] = useState(false);
  const entries = useMemo(() => rows.map(row => ({
    ...row, place: bookPlace(browserLocalStorage(), learning.accountScope, row.lesson),
  })), [rows, learning.accountScope]);
  const completed = entries.filter(entry => entry.place.completed).length;
  const unfinished = entries.filter(entry => !entry.place.done && entry.place.marks.length > 0);
  const visible = searchWorkbook(ongoing ? unfinished : entries, query);
  const list = useRef<HTMLDivElement>(null);

  // The list mounts after the level finishes loading, too late for normal
  // browser scroll restoration. Remember only the link, never the search text.
  useEffect(() => {
    const saved = history.state?.workbookReturn;
    if (saved?.scope !== learning.accountScope || saved.level !== level) return;
    const link = Array.from(list.current?.querySelectorAll('button') ?? [])
      .find(button => button.dataset.lesson === saved.id);
    link?.focus({preventScroll: true});
    link?.scrollIntoView({block: 'nearest'});
  }, [learning.accountScope, level]);

  function open(id: string) {
    history.replaceState({...history.state, workbookReturn: {scope: learning.accountScope, level, id}}, '');
    navigate('workbook', id);
  }

  return <section className="rl-ds rl-wb">
    <Button onClick={() => backToPath(navigate, level)}><ArrowLeft size={17} />К пути</Button>
    <h1>Рабочая тетрадь</h1>
    <p>Выбери урок, потренируй фразы и ответь вслух. Порядок уроков такой же, как в «Пути».</p>
    <nav className="rl-wb-levels" aria-label="Уровни тетради">
      {bookLevels.map(tab => <Button key={tab} variant={tab === level ? 'primary' : 'secondary'}
        aria-current={tab === level ? 'page' : undefined}
        onClick={() => navigate('workbook', tab, {replace: true})}>{tab}</Button>)}
    </nav>
    <input type="search" className="rl-wb-search" value={query} onChange={event => setQuery(event.target.value)}
      placeholder="Номер, тема или фраза" aria-label={'Поиск по тетради ' + level} maxLength={120} />
    <div className="rl-wb-tools rl-wb-count">
      <span role="status">{query.trim() || ongoing ? 'Найдено ' + visible.length : 'Пройдено ' + completed} из {entries.length}</span>
      {!!unfinished.length && <Button aria-pressed={ongoing} variant={ongoing ? 'primary' : 'secondary'}
        onClick={() => setOngoing(!ongoing)}>Начатые · {unfinished.length}</Button>}
    </div>
    <div className="rl-wb-list" ref={list}>{visible.map(({lesson, place, title, number, group}, i) => {
      const progress = place.done ? 'Пройдено' : place.marks.length === lesson.tasks.length ? 'Остался разговор'
        : place.marks.length ? 'Продолжить · ' + place.marks.length + ' из ' + lesson.tasks.length
          : taskCount(lesson.tasks.length) + ' и разговор';
      return <Fragment key={lesson.id}>
        {group && group !== visible[i - 1]?.group && <h2>{group}</h2>}
        <button type="button" className="rl-wb-entry" data-lesson={lesson.id} onClick={() => open(lesson.id)}>
          <span className="rl-wb-number" data-done={place.completed}>{number}</span>
          <span><strong>{lesson.title}</strong><small>{title}</small><small>{progress}</small></span>
          {place.completed ? <Check size={20} aria-label="Пройдено" /> : <ChevronRight size={20} aria-hidden="true" />}
        </button>
      </Fragment>;
    })}</div>
    {!visible.length && <p>Такого урока нет в подборке. <Button onClick={() => {setQuery(''); setOngoing(false);}}>
      Показать все уроки {level}
    </Button></p>}
    <small>Тетрадь сохраняет место в этом браузере. На зачёт и порядок основных уроков она не влияет.</small>
  </section>;
}

type Stage = 'intro' | 'tasks' | 'talk' | 'summary';
function Practice({row, following, learning, navigate}: Props & {row: Row; following?: WorkbookLesson}) {
  const {lesson} = row;
  const [place, setPlace] = useState(() => bookPlace(browserLocalStorage(), learning.accountScope, lesson));
  const [saved, setSaved] = useState<BookSave>('saved');
  const lastSaved = useRef(place);
  const [stage, setStage] = useState<Stage>(place.done ? 'summary' : 'intro');
  const [step, setStep] = useState(place.marks.length);
  const [retry, setRetry] = useState<number[]>();
  const top = useRef<HTMLHeadingElement>(null);
  const {tasks, talk} = lesson;
  const itemIndex = retry ? retry[step] : step;
  const total = retry?.length ?? tasks.length;
  const sound = useLessonSound(stage + step);
  const {stop} = sound;

  useEffect(() => {
    top.current?.focus({preventScroll: true});
    top.current?.scrollIntoView({block: 'nearest'});
    return stop;
  }, [stage, step, stop]);

  function update(value: BookPlace) {
    setPlace(value);
    const status = saveBookPlace(browserLocalStorage(), learning.accountScope, lesson, lastSaved.current, value);
    if (status === 'saved') lastSaved.current = value;
    setSaved(status);
  }
  function mark(value: Mark) {
    const marks = [...place.marks];
    marks[itemIndex] = value;
    update({...place, marks});
  }
  function startOver() {
    update(newRound(place));
    setRetry(undefined);
    setStep(0);
    setStage('intro');
  }
  function next() {
    if (step + 1 < total) setStep(step + 1);
    else setStage(retry ? 'summary' : 'talk');
  }
  const clean = place.marks.filter(mark => mark === 'ok').length;
  const missed = place.marks.flatMap((mark, i) => mark === 'ok' ? [] : [i]);
  const inPath = typeof window !== 'undefined' && history.state?.from?.page === 'course';
  function contents() {
    if (history.state?.from?.page === 'workbook' && (history.state.from.id || 'A0') === lesson.level) history.back();
    else navigate('workbook', lesson.level);
  }

  return <section className="rl-ds rl-wb" data-choice-shortcuts="">
    <div className="rl-wb-tools">
      <Button onClick={() => inPath ? backToPath(navigate, lesson.level) : contents()}>
        <ArrowLeft size={17}/>{inPath ? 'К пути' : 'К тетради'}
      </Button>
      <Button onClick={sound.toggle} aria-label={sound.enabled ? 'Выключить автозвук' : 'Включить автозвук'}
        aria-pressed={sound.enabled}>{sound.enabled ? <Volume2 size={18}/> : <VolumeX size={18}/>}Автозвук</Button>
    </div>
    <div className="rl-wb-count">{lesson.level} · Рабочая тетрадь · Урок {row.number}
      {stage === 'tasks' && (retry ? ' · Повторение' : '') + ' · ' + (step + 1) + ' из ' + total}
    </div>
    <h1 ref={top} tabIndex={-1}>{lesson.title}</h1>
    {saved === 'unavailable' && <p role="status">Браузер не сохранил место. Можно продолжать, пока эта страница открыта.</p>}
    {saved === 'conflict' && <div role="alert">
      <p>В другой вкладке изменилось место в уроке. Ответы в этой вкладке больше не сохраняются.</p>
      <Button onClick={() => window.location.reload()}>Открыть сохранённое место</Button>
    </div>}
    {stage === 'intro' && <>
      <p>К уроку «{row.title}»</p>
      <div className="rl-wb-paper">
        <h2><BookOpen size={19}/>{lesson.topic}</h2>
        <p>{lesson.rule}</p>
        {lesson.examples.map(line => <Phrase key={line.ro} {...{lesson, learning, line}} />)}
      </div>
      <div className="rl-wb-actions">
        <Button variant="primary" onClick={() => setStage(step >= tasks.length ? 'talk' : 'tasks')}>
          {step === tasks.length ? 'К разговору' : step ? 'Продолжить с задания ' + (step + 1) : 'Начать урок'}
        </Button>
        <Button onClick={() => navigate('learn', lesson.chapter)}>Открыть основной урок</Button>
      </div>
      <small>{taskCount(tasks.length)} и разговор. Место сохраняется в этом браузере.</small>
    </>}
    {stage === 'tasks' && <>
      <ProgressSegments steps={(retry ?? tasks.map((_, i) => i)).map((i, j) => {
        if (j > step) return 'pending';
        if (j === step) return 'current';
        return place.marks[i] === 'help' ? 'done' : place.marks[i] === 'warn' ? 'warn' :
          place.marks[i] === 'bad' ? 'bad' : 'ok';
      })} />
      <Question key={tasks[itemIndex].id} {...{lesson, learning, sound, mark, next}} task={tasks[itemIndex]}
        round={place.round + (retry ? 1 : 0)} nextLabel={step + 1 < total ? 'Дальше' : retry ? 'К итогам' : 'К разговору'} />
    </>}
    {stage === 'talk' && <Conversation {...{lesson, learning}} onFinish={() => {
      update({...place, done: true, completed: true});
      setStage('summary');
    }}/>}
    {stage === 'summary' && <>
      <div className="rl-wb-paper">
        <h2><Check size={22} /> Урок пройден</h2>
        <p>Верно без подсказки и замечаний по написанию — {clean} из {tasks.length}.</p>
        <small>Устный ответ ты проверяешь сам. Он не входит в счёт.</small>
        {!!missed.length && <Button onClick={() => {setRetry(missed); setStep(0); setStage('tasks');}}>
          Повторить трудные задания ({missed.length})
        </Button>}
        <details><summary>Посмотреть фразы урока</summary>
          {tasks.map(line => <Phrase key={line.id} {...{lesson, learning, line}}/>)}
          <Phrase lesson={lesson} learning={learning} line={{ro: talk.cue, ru: talk.translation}} />
          <Phrase lesson={lesson} learning={learning} line={{ro: talk.sample, ru: talk.meaning}} />
        </details>
      </div>
      <div className="rl-wb-actions">
        {following && <Button variant="primary" onClick={() => navigate('workbook', following.id, {replace: true})}>
          Следующий урок тетради
        </Button>}
        <Button onClick={contents}>Все уроки тетради</Button>
        <Button onClick={startOver}>Пройти заново</Button>
      </div>
    </>}
    {sound.message && <p role="status">{sound.message}</p>}
  </section>;
}

function Conversation({lesson, learning, onFinish}: LessonProps & {onFinish: () => void}) {
  const {talk} = lesson;
  const [shown, setShown] = useState(false);
  return <div className="rl-wb-paper">
    <h2><MessageCircle size={20}/>Ответь вслух</h2>
    <p>{talk.ask}</p>
    <LessonAudio item={{id: lesson.id + '.talk', audio: talk.cue}} answered={shown} onHelp={async () => true}/>
    <details><summary>Посмотреть перевод реплики</summary><p>{talk.translation}</p></details>
    {shown ? <>
      <p>Один из возможных ответов</p>
      <Phrase {...{lesson, learning}} line={{ro: talk.sample, ru: talk.meaning}} />
      <Button variant="primary" onClick={onFinish}>Завершить урок</Button>
    </> : <Button variant="primary" onClick={() => setShown(true)}>Сравнить с примером</Button>}
  </div>;
}

function Question({task, round, lesson, learning, sound, mark, next, nextLabel}: LessonProps & {
  task: WorkbookTask;
  round: number;
  sound: ReturnType<typeof useLessonSound>;
  mark: (value: Mark) => void;
  next: () => void;
  nextLabel: string;
}) {
  const [options] = useState(() => workbookOptions(task, round));
  const [value, setValue] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [assisted, setAssisted] = useState(false);
  const [heardOrRead, setHeardOrRead] = useState(false);
  const [result, setResult] = useState<Mark>();
  const feedback = useRef<HTMLDivElement>(null);
  const answer = task.kind === 'order' ? picked.map(i => options[i]).join(' ') : value;
  const needsAudio = task.kind === 'listen' && !heardOrRead;
  const ready = !needsAudio && (task.kind === 'order' ? picked.length === options.length : !!value.trim());

  useEffect(() => {
    if (result) feedback.current?.focus();
  }, [result]);

  function submit() {
    if (result || !ready) return;
    const checked = checkWorkbook(task, answer, assisted);
    sound.feedback(checked !== 'bad', task.ro);
    mark(checked);
    setResult(checked);
  }

  return <>
    <div className="rl-wb-paper">
      <h2>{task.ask}</h2>
      {task.kind === 'listen' && !result &&
        <LessonAudio item={{id: task.id, audio: task.ro}} answered={false}
          onPlayback={played => {if (played) setHeardOrRead(true);}}
          onHelp={async () => {setAssisted(true); setHeardOrRead(true); return true;}} />}
      {needsAudio && <small>Прослушай фразу до конца или открой текст с подсказкой.</small>}
      {task.kind !== 'listen' && <>
        {'text' in task && <p lang="ro">{task.text}</p>}
        <p>{task.promptRu ?? task.ru}</p>
      </>}
      {task.kind === 'gap' ?
        <div onKeyDown={event => {
          if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          }
        }}>
          <TypedAnswer value={value} onChange={setValue} readOnly={!!result} invalid={result === 'bad'} label="Твой ответ" />
        </div>
      : task.kind === 'order' ?
        <WordBank tokens={options} selectedIndices={picked} onChange={setPicked} checked={!!result}/>
      : <ChoiceOptions options={options} selectedIndex={value ? options.indexOf(value) : null}
          onSelect={index => setValue(options[index])} romanian={task.kind === 'choice'}
          correctIndex={result ? options.indexOf(task.answers[0]) : undefined} />}
      {!result && <Button variant="primary" disabled={!ready} onClick={submit}>Проверить</Button>}
    </div>
    {result && <div ref={feedback} className="rl-wb-paper rl-wb-feedback" data-result={result}
      role="status" tabIndex={-1}>
      <strong>{result === 'ok' ? 'Верно!' : result === 'help' ? 'Верно с подсказкой' :
        result === 'warn' ? 'Верно. Обрати внимание на румынские буквы.' : 'Пока не получилось'}</strong>
      <Phrase {...{lesson, learning}} line={task}/>
      <p>{task.why}</p>
      <Button variant="primary" onClick={next}>{nextLabel}</Button>
    </div>}
    {!result && <details className="rl-wb-hint" onToggle={event => {
      if (event.currentTarget.open) setAssisted(true);
    }}>
      <summary>Вспомнить правило</summary><p>{lesson.rule}</p>
    </details>}
  </>;
}
