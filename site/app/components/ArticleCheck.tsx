import type {DeepChapter} from '../../lib/course/deep-types.ts';

export function ArticleCheck({article}: {article: NonNullable<DeepChapter['articleCheck']>}) {
  return (
    <section>
      <h4>Чтение · Позиция автора</h4>
      <article lang="ro">
        <h5>{article.title}</h5>
        <p>{article.author}</p>
        {article.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      </article>
      <ol>{article.questions.map(question => <li key={question}>{question}</li>)}</ol>
      <details>
        <summary>Сверить с образцом · самопроверка без оценки</summary>
        <p lang="ro">{article.model}</p>
        <p>{article.explanation}</p>
      </details>
    </section>
  );
}
