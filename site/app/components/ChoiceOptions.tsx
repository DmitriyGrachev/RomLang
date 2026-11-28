import type {ReactNode} from 'react';
import {Check, X} from 'lucide-react';
import {choiceFeedback, type ChoiceGrade} from '../../lib/course/choice-feedback';

type Props = {
  name: string;
  choices: readonly string[];
  answer: string;
  onChange: (value: string) => void;
  gradeChoice?: (choice: string) => ChoiceGrade;
  renderChoice?: (choice: string) => ReactNode;
  showLetters?: boolean;
  lang?: string;
};

export default function ChoiceOptions({name, choices, answer, onChange, gradeChoice, renderChoice, showLetters, lang}: Props) {
  return choices.map((choice, index) => {
    const selected = answer === choice;
    const {state, label} = choiceFeedback(selected, gradeChoice?.(choice));
    return <label key={index} className={'choice-option' + (showLetters ? ' answer-option' : '')} data-choice-state={state}>
      <input type="radio" name={name} value={choice} checked={selected} disabled={!!gradeChoice} onChange={() => onChange(choice)}/>
      {showLetters && <span className="option-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>}
      <span className="choice-option-text" lang={lang}>{renderChoice ? renderChoice(choice) : choice}</span>
      {label && <span className="choice-option-feedback">
        {state === 'correct' && <Check size={16} aria-hidden="true"/>}
        {state === 'incorrect' && <X size={16} aria-hidden="true"/>}
        {label}
      </span>}
    </label>;
  });
}
