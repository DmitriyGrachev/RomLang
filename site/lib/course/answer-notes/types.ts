export type NoteKind = 'person' | 'tense' | 'agreement' | 'article' | 'order' | 'preposition'
  | 'pronoun' | 'interference' | 'meaning' | 'orthography' | 'form';

export type AnswerNote = readonly [
  exerciseId: string,
  entered: string,
  expected: string,
  kind: NoteKind,
  message: string,
];
