import {fold} from './engine.ts';

const wordToken = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu;
const grammarLabel = /^(?:[IV]+ спр\.|[мж]\. р\.|ср\. р\.|нет мн\. ч\.|неизм\.|только 3 л\.)$/u;

/** Match complete tokens, including tokens in multi-word answer variants. */
export function lessonAnswerMask(answers: readonly string[]) {
  const hidden = new Set(answers.flatMap(answer => (answer.match(wordToken) ?? []).map(fold)));
  const text = (value: string) => value.replace(wordToken, token => hidden.has(fold(token)) ? '…' : token);
  return {
    text,
    grammar: (value: string) => value.split(' · ').map(part => grammarLabel.test(part) ? part : text(part)).join(' · '),
  };
}
