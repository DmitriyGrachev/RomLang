import {explainCoverage} from '../../lib/course/explain-check.ts';
import {RomanianText} from '../ds/RomanianText.tsx';

/**
 * Informational self-check for a free-form explanation: which key Romanian
 * forms from the model answer appear in the learner's text. It never affects
 * grading or mastery.
 */
export function ExplainChecklist({answer, terms}: {answer: string; terms: string[]}) {
  if (terms.length === 0) return null;
  const coverage = explainCoverage(answer, terms);
  return (
    <div className="rl-lesson-keyterms">
      <p>Ключевые формы в вашем ответе:</p>
      <ul>
        {coverage.map(({term, found}) => (
          <li key={term} className={found ? 'rl-lesson-keyterm rl-lesson-keyterm-found' : 'rl-lesson-keyterm'}>
            {found && <span aria-hidden="true">✓ </span>}
            <RomanianText>{term}</RomanianText>
            <span className="rl-lesson-keyterm-state">{found ? ' — есть' : ' — нет'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
