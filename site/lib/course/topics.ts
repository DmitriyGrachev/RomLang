import data from './topic-index.json' with {type: 'json'};
import type {Snapshot, WordRecallItem} from './types.ts';

type Phrase = {ro: string; ru: string};
export type Topic = {
  id: string;
  title: string;
  after: string;
  words: string[];
  dialogue: string;
  cards: Record<string, Phrase & {example: Phrase}>;
};

export type TopicSummary = Omit<Topic, 'cards'>;
export const topics: TopicSummary[] = data;

export function topicAfter(chapterId: string): TopicSummary | undefined {
  return topics.find(topic => topic.after === chapterId);
}

export function answeredAll(snapshot: Snapshot, words: string[]) {
  return words.length > 0 && words.every(id => snapshot.wordAttempts[id]?.length > 0
    || snapshot.wordReviews[id + ':recognition']?.attempts > 0
    || snapshot.wordReviews[id + ':recall']?.attempts > 0);
}

export function topicDone(snapshot: Snapshot, topic: TopicSummary) {
  return answeredAll(snapshot, topic.words);
}

export function topicParts(topic: TopicSummary) {
  const size = topic.words.length <= 12 ? 12 : Math.ceil(topic.words.length / 2);
  return [topic.words.slice(0, size), topic.words.slice(size)].filter(part => part.length);
}

export type TopicTask =
  | {kind: 'pairs'; left: string[]; right: string[]}
  | {kind: 'listen'; id: string; options: string[]}
  | {kind: 'tiles'; phrase: Phrase; tokens: string[]}
  | {kind: 'write'; id: string; prompt: string; form: string};

function mix(items: string[], random: () => number, forceChange = true) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (forceChange && copy.every((item, index) => items[index] === item)) copy.push(...copy.splice(0, 1));
  return copy;
}

export function topicPlan(
  topic: Topic, words: string[], recall: Map<string, WordRecallItem>, random = Math.random,
) {
  const {cards} = topic;
  const tasks: TopicTask[] = [];
  const unique: string[] = [];
  for (const id of words) {
    if (!unique.some(other => cards[other].ru === cards[id].ru || cards[other].ro === cards[id].ro)) {
      unique.push(id);
    }
  }
  const left = unique.slice(0, unique.length === 9 ? 4 : 5);
  if (left.length >= 4) tasks.push({kind: 'pairs', left, right: mix(left, random)});
  else left.length = 0;

  const examples = words.map(id => cards[id].example)
    .filter((item, i, all) => all.findIndex(other => other.ro === item.ro) === i);
  const phrase = examples.find(item => new Set(item.ro.trim().split(/\s+/)).size > 1);
  const second = unique.length >= 9 ? unique.slice(-4) : [];
  const listening = words.filter(id => !left.includes(id) && !second.includes(id));
  if (!listening.length) listening.push(words[0]);
  for (const [i, id] of listening.entries()) {
    const alternatives = unique.filter(other => cards[other].ru !== cards[id].ru && cards[other].ro !== cards[id].ro);
    const options = mix([id, ...mix(alternatives, random, false).slice(0, 2)], random, false);
    tasks.push({kind: 'listen', id, options});
    if (i === 0 && phrase) tasks.push({kind: 'tiles', phrase, tokens: mix(phrase.ro.trim().split(/\s+/), random)});
  }
  if (second.length) tasks.push({kind: 'pairs', left: second, right: mix(second, random)});

  // The displayed form may include an article or a plural absent from the grading key.
  const exact = words.filter(id => recall.get(id)?.answers.includes(cards[id].ro));
  const id = exact[0] ?? words.find(key => recall.get(key)?.answers.length);
  const item = id && recall.get(id);
  if (!id || !item) throw new Error('В словаре нет слова для письма.');
  tasks.push({
    kind: 'write', id,
    prompt: exact.length ? cards[id].ru : item.prompt.split(' · ')[0],
    form: exact.length ? cards[id].ro : item.answers[0],
  });
  return {tasks, phrases: examples.slice(0, 3)};
}

export function recognition(wordId: string, recalled: boolean) {
  return {wordId, mode: 'recognition', recalled, assisted: true} as const;
}

export function written(wordId: string, answer: string) {
  return {wordId, mode: 'recall', answer: answer.trim(), assisted: true} as const;
}

export function matchPair(attempted: string[], left: string, right: string) {
  const correct = left === right;
  return {correct, review: attempted.includes(left) ? null : recognition(left, correct)};
}

export function assembled(task: Extract<TopicTask, {kind: 'tiles'}>, indices: number[]) {
  return indices.map(i => task.tokens[i]).join(' ') === task.phrase.ro.trim().replace(/\s+/g, ' ');
}
