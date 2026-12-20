/** Sentences about the dictionary itself. They say nothing about the word the learner tapped. */
const serviceNote = new RegExp([
  'Значение из учебного словаря курса\\. У слова могут быть другие значения в другом контексте\\.',
  'Это форма словарного слова «[^»]*»\\. Здесь дано значение основы; [^.]*\\.',
].join('|'), 'gu');

export function shownNote(note: string) {
  return note.replace(serviceNote, '').replace(/ {2,}/gu, ' ').trim();
}

const key = (gloss: string) => gloss.replace(/\([^()]*\)/gu, '').replace(/\s*(?::|\s—\s).*$/u, '')
  .toLocaleLowerCase('ru').trim();

/**
 * The index joins the translations of every card of a word: «где; куда / где / где; куда».
 * On the screen each meaning is needed once.
 */
export function shownMeaning(ru: string) {
  const seen = new Set<string>();
  const glosses = ru.match(/(?:\([^()]*\)|«[^«»]*»|(?!\s\/\s)[^;])+/gu) ?? [];
  const kept = glosses.map(gloss => gloss.replace(/^[\s/]+|\s+$/gu, '')).filter(gloss => {
    if (!gloss) return false;
    const parts = key(gloss).split(/\s*[,/]\s*/u).filter(Boolean);
    const repeated = parts.length > 0 && parts.every(part => seen.has(part));
    for (const part of parts) seen.add(part);
    return !repeated;
  });
  return kept.join('; ') || ru;
}
