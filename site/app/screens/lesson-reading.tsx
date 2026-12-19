'use client';

import {useEffect, useRef, useState, type ComponentProps, type ReactNode} from 'react';
import {loadChapter} from '../../lib/course/content-client.ts';
import type {Navigate} from '../components/CourseApp';
import {Button} from '../ds/Button.tsx';
import {useModal} from '../ds/useModal.ts';
import {focusReadingSection, LessonArticle} from './lesson-article.tsx';
import {ChapterSources} from './reference-text.tsx';
import './lesson.css';
import './lesson-reading.css';

type ReturnProps = {onClose: () => void; returnLabel?: string; sectionKey?: string};
type ArticleProps = ComponentProps<typeof LessonArticle>;

export function ReadingDialog({
  title, onClose, returnLabel = 'Вернуться к заданию', sectionKey, children,
}: ReturnProps & {title: string; children: ReactNode}) {
  const dialog = useModal(true);
  return <dialog ref={dialog} className="rl-ds rl-reading" aria-label={title} aria-modal="true"
    onKeyDown={event => event.stopPropagation()}
    onCancel={event => {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }}>
    <div className="rl-reading-bar">
      <Button onClick={onClose}>{returnLabel}</Button>
    </div>
    <ReadingBody sectionKey={sectionKey}>{children}</ReadingBody>
  </dialog>;
}

function ReadingBody({sectionKey, children}: {sectionKey?: string; children: ReactNode}) {
  const body = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!sectionKey) return;
    const frame = requestAnimationFrame(() => {
      if (body.current) focusReadingSection(body.current, sectionKey);
    });
    return () => cancelAnimationFrame(frame);
  }, [sectionKey]);
  return <article ref={body} className="rl-reading-body">{children}</article>;
}

export function LessonReading({onClose, returnLabel, sectionKey, ...article}: ArticleProps & ReturnProps) {
  return <ReadingDialog title={article.chapter.title} {...{onClose, returnLabel, sectionKey}}>
    <LessonArticle {...article} />
    <ChapterSources chapterId={article.chapter.id} />
  </ReadingDialog>;
}

type ChapterProps = ReturnProps & Pick<ArticleProps, 'chapterTitles'> & {id: string; navigate: Navigate};

export function ChapterReading({id, ...props}: ChapterProps) {
  const [chapterId, sectionKey] = id.split('~');
  return <ChapterRequest key={chapterId} id={chapterId} sectionKey={sectionKey} {...props} />;
}

function ChapterRequest({id, ...props}: ChapterProps) {
  const [bundle, setBundle] = useState<Awaited<ReturnType<typeof loadChapter>>>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    loadChapter(id).then(
      value => { if (active) setBundle(value); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [id, attempt]);

  if (bundle) return <LessonReading {...props} chapter={bundle.chapter} visuals={bundle.visuals} sources={bundle.sources} />;
  return <ReadingDialog title="Полное объяснение" onClose={props.onClose} returnLabel={props.returnLabel}>
    {failed ? <>
      <p role="alert">Не удалось загрузить главу.</p>
      <Button onClick={() => {
        setFailed(false);
        setAttempt(value => value + 1);
      }}>Повторить загрузку</Button>
    </> : <p role="status">Загружаем главу…</p>}
  </ReadingDialog>;
}
