import {findLexiconEntry} from '../../lib/course/lexicon-data.ts';
import {formatLexiconGrammar, lexiconSense} from '../../lib/course/lexicon.ts';

type Props = {
  cardId: string;
  lexiconId: string;
  translation: string;
  examples: string[];
  showGrammar?: boolean;
};

/** Supplement the original card or saved sentence only after it has been revealed. */
export default function LexiconUsage({cardId, lexiconId, translation, examples, showGrammar}: Props) {
  const entry = findLexiconEntry(lexiconId);
  if (!entry || (entry.id !== cardId && !entry.alsoIds?.includes(cardId))) return null;
  const sense = lexiconSense(entry, cardId);
  const example = examples.includes(sense.example.ro) ? undefined : sense.example;
  const meaning = sense.ru !== translation ? sense.ru : undefined;
  if (!showGrammar && !meaning && !example && !sense.note) return null;
  return <section>
    <h3>Словарная статья</h3>
    {showGrammar && <p>{formatLexiconGrammar(sense)}</p>}
    {meaning && <p><span lang="ro">{sense.lemma}</span> — {meaning}</p>}
    {sense.note && <p>{sense.note}</p>}
    {example && <blockquote><span lang="ro">{example.ro}</span> <span>{example.ru}</span></blockquote>}
  </section>;
}
