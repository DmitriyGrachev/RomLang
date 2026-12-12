import type {WordEntry} from '../../lib/course/types.ts';

type Props = {
  word?: Partial<WordEntry>;
  /** Only the card back shows one sentence and the grammar here. */
  context?: string;
};

export default function LexiconUsage({word, context}: Props) {
  if (!word?.lexiconId) return null;
  const {lexNote, lexTranslation, lexGrammar, lexLemma} = word;
  const grammar = context !== undefined && lexGrammar;
  const extra = word.lexExample ?? (context !== undefined ? word.examples?.[0] : undefined);
  const visible = context === undefined
    ? word.examples?.some(item => item.ro === extra?.ro)
    : context === extra?.ro;
  const example = visible ? undefined : extra;
  if (!grammar && !lexTranslation && !example && !lexNote) return null;
  return <section>
    <h3>Словарная статья</h3>
    {grammar && <p>{grammar}</p>}
    {lexTranslation && <p><span lang="ro">{lexLemma}</span> — {lexTranslation}</p>}
    {lexNote && <p>{lexNote}</p>}
    {example && <blockquote><span lang="ro">{example.ro}</span> <span>{example.ru}</span></blockquote>}
  </section>;
}
