'use client';

import {useEffect, useRef, useState} from 'react';
import {ContentLoadError, loadChapter} from '../../lib/course/content-client.ts';
import {dailyStudyActivity} from '../../lib/course/daily-study.ts';
import {gradeDeepAnswer} from '../../lib/course/deep-grading.ts';
import {isLessonShortcut} from '../../lib/course/ds-keyboard.ts';
import {orderedOptions} from '../../lib/course/exercise-order.ts';
import {buildLessonSteps, lessonFeedback, lessonPracticePayload, lessonRepair, type LessonStep} from '../../lib/course/lesson-steps.ts';
import type {LearningEvent} from '../../lib/course/types.ts';
import type {Navigate} from '../components/CourseApp';
import type {Learning} from '../components/useLearning';
import {Button} from '../ds/Button.tsx';
import {ChoiceOptions} from '../ds/ChoiceOptions.tsx';
import {DrawerPanel} from '../ds/DrawerPanel.tsx';
import type {FeedbackBarProps} from '../ds/FeedbackBar.tsx';
import {LessonShell} from '../ds/LessonShell.tsx';
import type {SegmentState} from '../ds/ProgressSegments.tsx';
import {RomanianText} from '../ds/RomanianText.tsx';
import {SayButton} from '../ds/SayButton.tsx';
import {TypedAnswer} from '../ds/TypedAnswer.tsx';
import {WordBank} from '../ds/WordBank.tsx';
import {LessonArticle, LessonExample} from './lesson-article.tsx';
import '../ds/tokens.css';
import './lesson.css';

type ChapterBundle = Awaited<ReturnType<typeof loadChapter>>;
type LoadState = {bundle: ChapterBundle} | {error: string} | null;

function chapterLoadMessage(error: unknown) {
  if (error instanceof ContentLoadError) {
    if (error.kind === 'missing') return 'Глава недоступна.';
    if (error.kind === 'integrity') return 'Не удалось проверить данные главы.';
  }
  return 'Не удалось загрузить главу.';
}

export default function LessonFlow({chapterId, learning, navigate}: {
  chapterId: string;
  learning: Learning;
  navigate: Navigate;
}) {
  return <LoadLesson key={JSON.stringify([learning.accountScope, chapterId])} chapterId={chapterId}
    learning={learning} onClose={() => navigate('today')} />;
}

function LoadLesson({chapterId, learning, onClose}: {chapterId: string; learning: Learning; onClose: () => void}) {
  const [load, setLoad] = useState<LoadState>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let current = true;
    void loadChapter(chapterId).then(
      bundle => { if (current) setLoad({bundle}); },
      error => { if (current) setLoad({error: chapterLoadMessage(error)}); },
    );
    return () => { current = false; };
  }, [chapterId, retry]);

  if (load && 'bundle' in load) return <LessonRun bundle={load.bundle} learning={learning} onClose={onClose} />;

  const error = load?.error;
  return (
    <LessonShell title="Глава" steps={[]} stepKey={retry} onClose={onClose} feedback={{
      state: 'idle', actionLabel: error ? 'Повторить загрузку' : 'Загрузка…', disabled: !error,
      onAction: () => {
        setLoad(null);
        setRetry(attempt => attempt + 1);
      },
    }}>
      <p role={error ? 'alert' : 'status'}>{error ?? 'Загружаем главу…'}</p>
    </LessonShell>
  );
}

const marks = {correct: 'ok', spelling: 'warn', incorrect: 'bad', pending: 'done'} as const;

export function LessonRun({bundle, learning, onClose}: {bundle: ChapterBundle; learning: Learning; onClose: () => void}) {
  const {chapter, coverage, visuals} = bundle;
  const [steps, setSteps] = useState(() => buildLessonSteps(chapter, learning.snapshot.study, coverage));
  const [index, setIndex] = useState(0);
  const [attempts, setAttempts] = useState<Record<string, LearningEvent>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [helped, setHelped] = useState(false);
  const [error, setError] = useState('');
  const submitted = useRef(false);
  const step = steps[index];
  const practice = step?.kind === 'practice' ? step : undefined;
  const exercise = practice?.exercise;
  const receipt = practice && attempts[practice.id];
  const result = receipt && exercise ? lessonFeedback(receipt, exercise) : undefined;
  const tokens = practice && exercise?.tokens ? orderedOptions(exercise.tokens, practice.id) : undefined;
  const romanianChoices = exercise?.choicesInRomanian ?? !practice?.choices?.some(choice => /\p{Script=Cyrillic}/u.test(choice));

  function advance() {
    submitted.current = false;
    setIndex(index + 1);
    setAnswer('');
    setSelected([]);
    setHelped(false);
    setError('');
  }

  function check() {
    if (!practice || submitted.current || !answer.trim()) return;
    try {
      submitted.current = true;
      const event = learning.send('study', lessonPracticePayload(chapter.id, practice, answer, helped));
      setAttempts(previous => ({...previous, [practice.id]: event}));
      const repair = lessonRepair(practice, lessonFeedback(event, practice.exercise).status);
      if (repair) setSteps(previous => [...previous, repair]);
      setError('');
    } catch (issue) {
      submitted.current = false;
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить ответ.');
    }
  }

  function revealHint() {
    if (!exercise || helped || submitted.current) return;
    try {
      learning.send('study', {chapterId: chapter.id, action: 'help', targetId: exercise.id});
      setHelped(true);
      setError('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Не удалось открыть подсказку.');
    }
  }

  const segments: SegmentState[] = steps.map((entry, position) => {
    const attempt = attempts[entry.id];
    if (entry.kind === 'practice' && attempt) return marks[lessonFeedback(attempt, entry.exercise).status];
    if (position === index) return 'current';
    return position < index ? 'done' : 'pending';
  });
  const feedback: FeedbackBarProps = result && practice ? {
    state: result.status === 'pending' ? 'idle' : marks[result.status],
    title: result.status === 'pending' ? 'Ответ сохранён для самопроверки' : undefined,
    actionLabel: 'Дальше',
    onAction: advance,
    body: <div className="rl-lesson-feedback-detail">
      {result.canonical && (!romanianChoices || /\p{Script=Cyrillic}/u.test(result.canonical)
        ? <span>{result.canonical}</span>
        : <span className="rl-lesson-phrase"><RomanianText>{result.canonical}</RomanianText><SayButton text={result.canonical} /></span>)}
      {practice.exercise.explanation && <p>{practice.exercise.explanation}</p>}
      {result.status === 'pending' && <p>Свободное объяснение требует проверки по смыслу.</p>}
      {lessonRepair(practice, result.status) && <p>Задание вернётся в конце урока.</p>}
    </div>,
  } : step ? {
    state: 'idle',
    actionLabel: !exercise ? 'Дальше' : exercise.kind === 'explain' ? 'Сохранить ответ' : 'Проверить',
    disabled: Boolean(exercise && !answer.trim()),
    onAction: exercise ? check : advance,
  } : {state: 'idle', actionLabel: 'Вернуться к Сегодня', onAction: onClose};

  return (
    <LessonShell title={`${chapter.level} · Глава`} steps={segments} stepKey={step?.id ?? 'summary'} feedback={feedback} onClose={onClose}>
      {step?.kind === 'theory' && (
        <section className="rl-lesson-scene">
          <p className="rl-lesson-label">Теория · {chapter.title}</p>
          <h2>{step.section.title}</h2>
          {step.paragraphs.map((paragraph, position) => <p key={position}>{paragraph}</p>)}
          <div className="rl-lesson-examples">
            {step.examples.map((example, position) => <LessonExample key={position} example={example} />)}
          </div>
          <Button className="rl-lesson-more" onClick={() => setDrawerOpen(true)}>Полное объяснение</Button>
        </section>
      )}
      {practice && exercise && (
        <section className="rl-lesson-scene">
          <p className="rl-lesson-label">{practice.repair ? 'Повтор задания' : exercise.audio ? 'Аудирование' : 'Практика'}</p>
          {exercise.audio && <div className="rl-lesson-listen"><SayButton text={exercise.audio} /></div>}
          <h2>{exercise.prompt}</h2>
          {exercise.context && <p>{exercise.context}</p>}
          {practice.choices ? (
            <ChoiceOptions options={practice.choices} selectedIndex={selected[0] ?? null}
              romanian={romanianChoices}
              correctIndex={result ? practice.choices.findIndex(choice => choice === result.canonical
                || (!result.canonical && gradeDeepAnswer(choice, exercise).status === 'correct')) : undefined}
              onSelect={choice => {
                setSelected([choice]);
                setAnswer(practice.choices![choice]);
              }} />
          ) : tokens ? (
            <WordBank tokens={tokens} selectedIndices={selected} checked={Boolean(result)} onChange={indices => {
              setSelected(indices);
              setAnswer(indices.map(position => tokens[position]).join(' '));
            }} />
          ) : exercise.kind === 'explain' ? (
            <textarea className="rl-ds-input rl-lesson-open-answer" data-autofocus="" rows={5} maxLength={4000}
              aria-label="Объяснение своими словами" value={answer} readOnly={Boolean(result)}
              onChange={event => setAnswer(event.currentTarget.value)}
              onKeyDown={event => {
                if (event.key !== 'Enter') return;
                if (event.repeat) event.preventDefault();
                if (!isLessonShortcut(event.nativeEvent)) return;
                event.preventDefault();
                if (!feedback.disabled) feedback.onAction();
              }} />
          ) : (
            <TypedAnswer value={answer} readOnly={Boolean(result)} invalid={result?.status === 'incorrect'}
              onChange={value => setAnswer(value.slice(0, 4000))} />
          )}
          {!result && exercise.hint && (helped
            ? <p className="rl-lesson-hint">{exercise.hint}</p>
            : <Button className="rl-lesson-more" onClick={revealHint}>Подсказка</Button>)}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
      {!step && <LessonSummary chapterTitle={chapter.title} steps={steps} attempts={attempts} learning={learning} />}
      {drawerOpen && <DrawerPanel title="Полное объяснение" open onClose={() => setDrawerOpen(false)}>
        <LessonArticle chapter={chapter} visuals={visuals} />
      </DrawerPanel>}
    </LessonShell>
  );
}

function LessonSummary({chapterTitle, steps, attempts, learning}: {
  chapterTitle: string;
  steps: LessonStep[];
  attempts: Record<string, LearningEvent>;
  learning: Learning;
}) {
  let total = 0;
  let firstRight = 0;
  let points = 0;
  for (const step of steps) {
    if (step.kind === 'theory') continue;
    if (!step.repair) total++;
    if (attempts[step.id]?.payload.status !== 'correct') continue;
    if (!step.repair) firstRight++;
    points += step.repair ? 1 : 3;
  }
  const {snapshot, derived, watermark} = learning;
  const {streak} = dailyStudyActivity(snapshot, new Date(), derived ? {derived, watermark: watermark ?? null} : undefined);
  return (
    <section className="rl-lesson-scene">
      <p className="rl-lesson-label">Урок завершён</p>
      <h2>{chapterTitle}</h2>
      <dl className="rl-lesson-facts">
        <div><dt>С первого раза</dt><dd>{firstRight} из {total}</dd></div>
        <div><dt>Очки за урок</dt><dd>+{points}</dd></div>
        <div><dt>Серия, дней</dt><dd>{streak}</dd></div>
      </dl>
      <p>Слов отправлено в повторение — 0.</p>
      <p>Освоение темы засчитается после самостоятельной проверки и проверки через сутки.</p>
    </section>
  );
}
