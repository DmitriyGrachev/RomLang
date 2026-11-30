import type {DeepChapter, DeepExample} from '../../lib/course/deep-types.ts';
import type {TheoryVisual} from '../../lib/course/theory-visual-types.ts';
import {RomanianText} from '../ds/RomanianText.tsx';
import {SayButton} from '../ds/SayButton.tsx';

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

function RuleVisual({visual}: {visual: TheoryVisual}) {
  return (
    <figure className="rl-lesson-visual">
      <figcaption><h4>{visual.title}</h4><p>{visual.intro}</p></figcaption>
      {visual.frames.map(frame => {
        const nodes = new Map(frame.nodes.map(node => [node.id, node]));
        return <div key={frame.id}>
          <h5>{frame.label}</h5>
          <p>{frame.caption}</p>
          {frame.axis && <p>{frame.axis.start} → {frame.axis.end}</p>}
          <dl className="rl-lesson-visual-nodes">
            {frame.nodes.map(node => <div key={node.id}>
              <dt>{node.label}</dt>
              <dd>{node.lang === 'ro' ? <RomanianText>{node.text}</RomanianText> : node.text}</dd>
              <dd>{node.note}</dd>
            </div>)}
          </dl>
          {frame.links.length > 0 && <ul>
            {frame.links.map(({from, to, label}) => <li key={`${from}:${to}`}>
              {nodes.get(from)?.label} → {nodes.get(to)?.label} — {label}
            </li>)}
          </ul>}
          <p>{frame.explanation}</p>
        </div>;
      })}
      <p>{visual.takeaway}</p>
      <p>{visual.caution}</p>
    </figure>
  );
}

export function LessonArticle({chapter, visuals}: {chapter: DeepChapter; visuals: TheoryVisual[]}) {
  return (
    <div className="rl-lesson-article">
      <h3>{chapter.title}</h3>
      <p>{chapter.summary}</p>
      {chapter.sections.map((section, index) => <section key={index}>
        <h4>{section.title}</h4>
        {section.body.map((paragraph, position) => <p key={position}>{paragraph}</p>)}
        {visuals.filter(visual => visual.section === section.key).map(visual => <RuleVisual key={visual.id} visual={visual} />)}
      </section>)}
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
        <p>{form.note}</p>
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
    </div>
  );
}
