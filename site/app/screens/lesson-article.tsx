import {LessonWords, type LessonTap} from './lesson-help.tsx';
import {textbookAnchor} from '../../lib/course/textbook.ts';
import {lessonExampleSpeech} from '../../lib/course/audio-manifest.ts';
import {tableRowSpeech} from '../../lib/course/brief-speech.ts';
import type {MouseEvent} from 'react';
import type {BriefScreen, DeepChapter, DeepExample} from '../../lib/course/deep-types.ts';
import type {TheoryVisual} from '../../lib/course/theory-visual-types.ts';
import type {loadChapter} from '../../lib/course/content-client.ts';
import type {Navigate} from '../components/CourseApp';
import {TheoryVisualFigure} from '../components/TheoryVisualFigure.tsx';
import {ArticleCheck} from '../components/ArticleCheck.tsx';
import {RomanianText} from '../ds/RomanianText.tsx';
import {SayButton} from '../ds/SayButton.tsx';
import {pageHref} from '../shell/routing.ts';

export function LessonExample({example, explain, tap}: {tap?: LessonTap; example: Pick<DeepExample, 'ro' | 'ru'> & {why?: string}; explain?: boolean}) {
  const spoken = lessonExampleSpeech(example.ro);
  return (
    <div className="rl-lesson-example">
      <div className="rl-lesson-phrase">
        {spoken && <SayButton text={spoken} />}
        <RomanianText>{tap ? <LessonWords {...tap} text={example.ro} /> : example.ro}</RomanianText>
      </div>
      <p>{example.ru}</p>
      {explain && <p>{example.why}</p>}
    </div>
  );
}

/** Экран короткой теории: одна мысль и примеры со звуком. В режиме чтения заголовок меньше. */
export function LessonBrief({screen, nested, tap}: {tap?: LessonTap; screen: BriefScreen; nested?: boolean}) {
  const {title, text, lines, table, mistakes} = screen;
  const Heading = nested ? 'h5' : 'h2';
  return <>
    <Heading>{title}</Heading>
    {table && <div className="rl-lesson-table rl-lesson-brief-table" tabIndex={0} role="region" aria-label={title}>
      <table>
        <thead><tr>
          {table.headers.map((header, index) => <th key={index} scope="col">{header}</th>)}
          <th scope="col"><span className="rl-ds-visually-hidden">Звук</span></th>
        </tr></thead>
        <tbody>{table.rows.map((row, index) => {
          const speech = tableRowSpeech(row);
          return <tr key={index}>
            {row.map((cell, column) => <td key={column}>{cell}</td>)}
            <td>{speech && <SayButton text={speech} label={'Послушать: ' + speech} />}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    {lines && <div className="rl-lesson-examples">
      {lines.map(({note, ...line}, index) => <LessonExample tap={tap} key={index} example={{...line, why: note}} explain={Boolean(note)} />)}
    </div>}
    {text?.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
    {mistakes?.map(({wrong, right, why}, index) => <div key={index}>
      <p>
        <span className="rl-ds-visually-hidden">Ошибка: </span><s><RomanianText>{wrong}</RomanianText></s>
        <span aria-hidden="true"> → </span>
        <span className="rl-ds-visually-hidden">Правильно: </span><RomanianText>{right}</RomanianText>
      </p>
      <p>{why}</p>
    </div>)}
  </>;
}

export function focusReadingSection(root: HTMLElement, key: string) {
  const id = key.startsWith('textbook-') ? key : textbookAnchor(key);
  const target = Array.from(root.querySelectorAll<HTMLElement>('[id]')).find(item => item.id === id);
  target?.focus({preventScroll: true});
  target?.scrollIntoView({block: 'start'});
}

export function ReadingContents({items}: {items: {key: string; title: string}[]}) {
  return <nav aria-label="Оглавление" className="rl-reading-contents">
    <strong>Оглавление</strong>
    <ul>{items.map(({key, title}) => <li key={key}>
      <button type="button" aria-controls={textbookAnchor(key)} onClick={event => {
        const dialog = event.currentTarget.closest('dialog');
        if (dialog) focusReadingSection(dialog, key);
      }}>{title}</button>
    </li>)}</ul>
  </nav>;
}

function anchor(key: string) {
  return {id: textbookAnchor(key), tabIndex: -1};
}

export function LessonArticle({chapter, visuals, sources, chapterTitles, navigate, tap}: {
  tap?: LessonTap;
  chapter: DeepChapter;
  visuals: readonly TheoryVisual[];
  sources: Awaited<ReturnType<typeof loadChapter>>['sources'];
  chapterTitles?: ReadonlyMap<string, string>;
  navigate?: Navigate;
}) {
  const sections = chapter.sections.map(({key, title}, index) => ({
    key: chapter.sections.findIndex(item => item.key === key) === index ? key : key + '-' + index,
    title,
  }));
  const forms = chapter.forms.map(({title}, index) => ({key: index ? 'forms-' + index : 'forms', title}));
  const hasSources = Boolean(chapter.ruleReferences?.length || Object.keys(sources).length);
  function chapterLink(page: 'theory' | 'academy' | 'deep' | 'portfolio' | 'speaking', id: string, label: string) {
    function follow(event: MouseEvent<HTMLAnchorElement>) {
      if (!navigate || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(page, id);
    }
    return <li key={id}><a href={pageHref(page, id)} onClick={follow}>{label}</a></li>;
  }
  return (
    <div className="rl-lesson-article">
      <h3>{chapter.title}</h3>
      <p>{chapter.summary}</p>
      <ReadingContents items={[
        ...(chapter.brief ? [{key: 'brief', title: 'Коротко'}] : []),
        {key: 'goals', title: 'Чему ты научишься'},
        ...sections, ...forms,
        {key: 'examples', title: 'Примеры с объяснением'},
        {key: 'comparison', title: 'Сравните смысл'},
        {key: 'mistakes', title: 'Типичные ошибки'},
        {key: 'explain', title: 'Объясните своими словами'},
        ...(chapter.articleCheck ? [{key: 'article', title: 'Позиция автора'}] : []),
        ...(chapter.writing.transferLabel || chapter.speaking.reply ? [{key: 'work', title: 'Самостоятельная работа'}] : []),
        ...(chapter.vocabulary?.length ? [{key: 'vocabulary', title: 'Слова этой главы'}] : []),
        ...(chapter.legacyLessonIds.length || chapter.academyIds.length ? [{key: 'related', title: 'Связанные уроки и темы'}] : []),
        ...(hasSources ? [{key: 'sources', title: 'Источники'}] : []),
      ]} />
      {chapter.brief && <section>
        <h4 {...anchor('brief')}>Коротко</h4>
        {chapter.brief.map((screen, index) => <LessonBrief tap={tap} key={index} screen={screen} nested />)}
      </section>}
      <section>
        <h4 {...anchor('goals')}>Чему ты научишься</h4>
        <ul>{chapter.objectives.map(objective => <li key={objective.id}>{objective.label}</li>)}</ul>
        {chapter.prerequisites.length > 0 && <>
          <h5>Подготовка</h5>
          <ul>{chapter.prerequisites.map(id => chapterLink('deep', id, chapterTitles?.get(id) ?? id))}</ul>
        </>}
      </section>
      {chapter.sections.map((section, index) => <section key={index}>
        <h4 {...anchor(sections[index].key)}>{section.title}</h4>
        {section.body.map((paragraph, position) => <p key={position}>{paragraph}</p>)}
        {visuals.filter(visual => chapter.sections.findIndex(item => item.key === visual.section) === index)
          .map(visual => <TheoryVisualFigure key={visual.id} visual={visual} />)}
      </section>)}
      {visuals.filter(visual => !chapter.sections.some(section => section.key === visual.section))
        .map(visual => <TheoryVisualFigure key={visual.id} visual={visual} />)}
      {chapter.forms.map((form, index) => <section key={index}>
        <h4 {...anchor(forms[index].key)}>{form.title}</h4>
        <div className={chapter.brief ? "rl-lesson-table rl-lesson-brief-table" : "rl-lesson-table"} tabIndex={0} role="region" aria-label={form.title}>
          <table>
            <thead><tr>{form.headers.map((header, position) => <th key={position} scope="col">{header}</th>)}</tr></thead>
            <tbody>{form.rows.map((row, position) => <tr key={position}>
              {row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {form.note && <p>{form.note}</p>}
      </section>)}
      <section>
        <h4 {...anchor('examples')}>Примеры с объяснением</h4>
        {chapter.examples.map((example, index) => <LessonExample tap={tap} key={index} example={example} explain />)}
      </section>
      <section>
        <h4 {...anchor('comparison')}>Сравните смысл</h4>
        {chapter.contrasts.map(({left, right, why}, index) => <div key={index}>
          <LessonExample tap={tap} example={left} />
          <LessonExample tap={tap} example={right} />
          <p>{why}</p>
        </div>)}
      </section>
      <section>
        <h4 {...anchor('mistakes')}>Типичные ошибки</h4>
        {chapter.pitfalls.map(({wrong, right, why}, index) => <div key={index}>
          <p><s><RomanianText>{wrong}</RomanianText></s> → <RomanianText>{right}</RomanianText></p>
          <p>{why}</p>
        </div>)}
      </section>
      <section>
        <h4 {...anchor('explain')}>Объясните своими словами</h4>
        <ol>{chapter.selfExplanation.map((question, index) => <li key={index}>{question}</li>)}</ol>
      </section>
      {chapter.articleCheck && <div {...anchor('article')}><ArticleCheck article={chapter.articleCheck} /></div>}
      {(chapter.writing.transferLabel || chapter.speaking.reply) && <section>
        <h4 {...anchor('work')}>Самостоятельная работа</h4>
        <ul>
          {chapter.writing.transferLabel && chapterLink('portfolio', chapter.id+'~transfer', chapter.writing.transferLabel)}
          {chapter.speaking.reply && chapterLink('speaking', chapter.id, 'Разыграть диалог')}
        </ul>
      </section>}
      {Boolean(chapter.vocabulary?.length) && <section>
        <h4 {...anchor('vocabulary')}>Слова этой главы</h4>
        <dl className="rl-lesson-vocabulary">
          {chapter.vocabulary?.map(({ro, ru, note}, index) => <div key={index}>
            <dt><RomanianText>{ro}</RomanianText></dt>
            <dd>{ru}{note && <p>{note}</p>}</dd>
          </div>)}
        </dl>
      </section>}
      {(chapter.legacyLessonIds.length > 0 || chapter.academyIds.length > 0) && <section>
        <h4 {...anchor('related')}>Связанные уроки и темы</h4>
        <ul>
          {chapter.legacyLessonIds.map(id => chapterLink('theory', id, `Базовый урок ${id} →`))}
          {chapter.academyIds.map(id => chapterLink('academy', id, `Жизненная тема ${id} →`))}
        </ul>
      </section>}
      {hasSources && <section>
        <h4 {...anchor('sources')}>Источники</h4>
        <ul>
          {chapter.ruleReferences?.map(({title, url, note}) => <li key={url + title}>
            <a href={url} target="_blank" rel="noreferrer">{title}</a> {note}
          </li>)}
          {Object.entries(sources).map(([id, {title, url, use}]) => <li key={id}>
            <a href={url} target="_blank" rel="noreferrer">{title}</a> {use}
          </li>)}
        </ul>
      </section>}
    </div>
  );
}
