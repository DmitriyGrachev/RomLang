import type { VocabularyWord } from '../../../lib/course/view-data/today-visuals.ts';
import { Panel } from '../../ds/Panel.tsx';
import { RomanianText } from '../../ds/RomanianText.tsx';
import { SayButton } from '../../ds/SayButton.tsx';

/** One or two words from the current chapter. Only listening; nothing here is recorded. */
export function WordChips({ words }: { words: readonly VocabularyWord[] }) {
  if (!words.length) return null;
  return (
    <section className="rl-today-words" aria-labelledby="rl-today-words">
      <h2 id="rl-today-words">Слова дня</h2>
      <ul role="list">
        {words.map(word => (
          <li key={word.ro}>
            <Panel className="rl-today-word">
              <div>
                <RomanianText>{word.ro}</RomanianText>
                <span>{word.ru}</span>
              </div>
              <SayButton text={word.ro} label={`Послушать «${word.ro}»`} />
            </Panel>
          </li>
        ))}
      </ul>
    </section>
  );
}
