import type {MouseEvent} from 'react';
import type {DeepChapter, DeepExample} from '../../lib/course/deep-types.ts';
import type {TheoryVisual} from '../../lib/course/theory-visual-types.ts';
import type {loadChapter} from '../../lib/course/content-client.ts';
import type {Navigate} from '../components/CourseApp';
import {TheoryVisualFigure} from '../components/TheoryVisualFigure.tsx';
import {ArticleCheck} from '../components/ArticleCheck.tsx';
import {RomanianText} from '../ds/RomanianText.tsx';
import {SayButton} from '../ds/SayButton.tsx';
import {pageHref} from '../shell/routing.ts';

export function LessonExample({example, explain}: {example: DeepExample; explain?: boolean}) {
  return (
    <div className="rl-lesson-example">
      <div className="rl-lesson-phrase">
        <SayButton text={example.ro} />
        <RomanianText>{example.ro}</RomanianText>
      </div>
      <p>{example.ru}</p>
      {explain && <p>{example.why}</p>}
    </div>
  );
}

export function LessonArticle({chapter, visuals, sources, chapterTitles, navigate}: {
  chapter: DeepChapter;
  visuals: readonly TheoryVisual[];
  sources: Awaited<ReturnType<typeof loadChapter>>['sources'];
  chapterTitles?: ReadonlyMap<string, string>;
  navigate?: Navigate;
}) {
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
      <section>
        <h4>О теме и учебных целях</h4>
        <ul>{chapter.objectives.map(objective => <li key={objective.id}>{objective.label}</li>)}</ul>
        {chapter.prerequisites.length > 0 && <>
          <h5>Подготовка</h5>
          <ul>{chapter.prerequisites.map(id => chapterLink('deep', id, chapterTitles?.get(id) ?? id))}</ul>
        </>}
      </section>
      {chapter.sections.map((section, index) => <section key={index}>
        <h4>{section.title}</h4>
        {section.body.map((paragraph, position) => <p key={position}>{paragraph}</p>)}
        {visuals.filter(visual => chapter.sections.findIndex(item => item.key === visual.section) === index)
          .map(visual => <TheoryVisualFigure key={visual.id} visual={visual} />)}
      </section>)}
      {visuals.filter(visual => !chapter.sections.some(section => section.key === visual.section))
        .map(visual => <TheoryVisualFigure key={visual.id} visual={visual} />)}
      {chapter.forms.map((form, index) => <section key={index}>
        <h4>{form.title}</h4>
        <div className="rl-lesson-table" tabIndex={0} role="region" aria-label={form.title}>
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
        <h4>Примеры с объяснением</h4>
        {chapter.examples.map((example, index) => <LessonExample key={index} example={example} explain />)}
      </section>
      <section>
        <h4>Сравните смысл</h4>
        {chapter.contrasts.map(({left, right, why}, index) => <div key={index}>
          <LessonExample example={left} />
          <LessonExample example={right} />
          <p>{why}</p>
        </div>)}
      </section>
      <section>
        <h4>Типичные ошибки</h4>
        {chapter.pitfalls.map(({wrong, right, why}, index) => <div key={index}>
          <p><s><RomanianText>{wrong}</RomanianText></s> → <RomanianText>{right}</RomanianText></p>
          <p>{why}</p>
        </div>)}
      </section>
      <section>
        <h4>Объясните своими словами</h4>
        <ol>{chapter.selfExplanation.map((question, index) => <li key={index}>{question}</li>)}</ol>
      </section>
      {chapter.articleCheck && <ArticleCheck article={chapter.articleCheck} />}
      {(chapter.writing.transferLabel || chapter.speaking.reply) && <section>
        <h4>Самостоятельная работа</h4>
        <ul>
          {chapter.writing.transferLabel && chapterLink('portfolio', chapter.id+'~transfer', chapter.writing.transferLabel)}
          {chapter.speaking.reply && chapterLink('speaking', chapter.id, 'Разыграть диалог в два шага')}
        </ul>
      </section>}
      {Boolean(chapter.vocabulary?.length) && <section>
        <h4>Слова этой главы</h4>
        <dl className="rl-lesson-vocabulary">
          {chapter.vocabulary?.map(({ro, ru, note}, index) => <div key={index}>
            <dt><RomanianText>{ro}</RomanianText></dt>
            <dd>{ru}{note && <p>{note}</p>}</dd>
          </div>)}
        </dl>
      </section>}
      {(chapter.legacyLessonIds.length > 0 || chapter.academyIds.length > 0) && <section>
        <h4>Связанные уроки и темы</h4>
        <ul>
          {chapter.legacyLessonIds.map(id => chapterLink('theory', id, `Базовый урок ${id} →`))}
          {chapter.academyIds.map(id => chapterLink('academy', id, `Жизненная тема ${id} →`))}
        </ul>
      </section>}
      {Boolean(chapter.ruleReferences?.length || Object.keys(sources).length) && <section>
        <h4>Источники</h4>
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
