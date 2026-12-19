import { grammarSections } from './catalog.ts';

export type RuleLink = {
  layer: 'deep' | 'legacy' | 'academy' | 'guide';
  targetId: string;
  ruleId: string;
  role: 'introduces' | 'extends' | 'uses';
};

// Дополнительные привязки из карты R9. Основные главы берём из самих статей.
const related: Record<string, string[]> = {
  'A1.01': ['spelling-diacritics'],
  'A1.02': ['spelling-protective-h'],
  'A1.03': ['verbs-fi', 'pronouns-subject'],
  'A1.04': ['pronouns-address'],
  'A1.05': ['nouns-gender'],
  'A1.06': ['nouns-plural', 'nouns-indefinite'],
  'A1.07': ['nouns-definite'],
  'A1.08': ['nouns-adjectives'],
  'A1.09': ['numbers-de'],
  'A1.10': ['moods-indicativ-prezent'],
  'A1.11': ['verbs-modal'],
  'A1.12': ['spelling-negatives', 'pronouns-questions', 'spelling-question-mark'],
  'A1.13': ['numbers-gender', 'numbers-de'],
  'A1.14': ['numbers-clock', 'numbers-dates'],
  'A1.15': ['moods-perfect-compus'],
  'A1.16': ['moods-viitor'],
  'A1.18': ['nouns-possessives'],
  'A1.19': ['prepositions-route'],
  'A2.01': ['pronouns-se'],
  'A2.02': ['verbs-modal'],
  'A2.03': ['moods-conjunctiv-prezent'],
  'A2.05': ['moods-perfect-compus'],
  'A2.06': ['spelling-past-pronouns', 'spelling-commands'],
  'A2.08': ['moods-imperfect'],
  'A2.09': ['moods-viitor'],
  'A2.11': ['prepositions-duration'],
  'A2.13': ['pronouns-position', 'prepositions-person', 'pronouns-doubling'],
  'A2.14': ['pronouns-dative', 'pronouns-experiencer'],
  'A2.15': ['nouns-genitive-dative'],
  'ACA.A1.01': ['spelling-negatives', 'verbs-fi', 'pronouns-address', 'pronouns-subject'],
  'ACA.A1.02': ['numbers-de'],
  'ACA.A1.03': ['numbers-clock', 'numbers-dates', 'numbers-gender'],
  'ACA.A1.04': ['nouns-definite'],
  'ACA.A1.06': ['moods-indicativ-prezent', 'pronouns-se'],
  'ACA.A1.07': ['nouns-indefinite'],
  'ACA.A1.10': ['nouns-adjectives'],
  'ACA.A1.11': ['prepositions-route'],
  'ACA.A2.01': ['moods-perfect-compus'],
  'ACA.A2.02': ['pronouns-dative', 'pronouns-experiencer', 'nouns-genitive-dative'],
  'ACA.A2.03': ['moods-conjunctiv-prezent', 'moods-viitor'],
  'ACA.A2.06': ['verbs-modal'],
  'ACA.A2.07': ['pronouns-position', 'spelling-past-pronouns', 'spelling-commands', 'numbers-de'],
  'ACA.B1.03': ['moods-conditional-prezent'],
  'ACA.B1.04': ['connectors-condition'],
  'ACA.B1.14': ['prepositions-duration'],
  'B1.01': ['moods-imperfect'],
  'B1.05': ['nouns-genitive-dative'],
  'B1.06': ['nouns-possessives'],
  'B1.07': ['prepositions-person', 'pronouns-doubling'],
  'B1.11': ['connectors-cause'],
  'B1.13': ['moods-conditional-prezent'],
  'B1.14': ['connectors-condition'],
  'G.A0.01': ['spelling-negatives', 'pronouns-questions', 'spelling-question-mark', 'pronouns-subject', 'spelling-diacritics'],
  'G.A1.02': ['numbers-de'],
  'G.A1.03': ['spelling-negatives', 'pronouns-address'],
  'G.A1.06': ['nouns-plural'],
  'G.A1.07': ['nouns-gender'],
  'G.A1.11': ['moods-indicativ-prezent'],
  'G.A1.12': ['spelling-negatives', 'pronouns-se'],
  'G.A1.13': ['prepositions-route'],
  'G.A1.17': ['spelling-question-mark'],
  'G.A1.18': ['moods-conjunctiv-prezent'],
  'G.A1.19': ['moods-conjunctiv-prezent'],
  'G.A1.20': ['moods-viitor'],
  'G.A1.21': ['moods-perfect-compus'],
  'G.A1.22': ['pronouns-dative', 'pronouns-experiencer'],
  'G.A1.24': ['connectors-cause'],
  'G.A2.02': ['pronouns-position'],
  'G.A2.03': ['pronouns-experiencer'],
  'G.A2.04': ['pronouns-doubling'],
  'G.A2.05': ['pronouns-dative', 'pronouns-experiencer'],
  'G.A2.06': ['nouns-possessives'],
  'G.A2.07': ['pronouns-se'],
  'G.A2.09': ['spelling-past-pronouns', 'spelling-commands'],
  'G.A2.15': ['numbers-de'],
  'G.A2.20': ['connectors-condition'],
  'G.A2.29': ['numbers-de'],
  'G.B1.01': ['moods-imperfect'],
  'G.B1.03': ['nouns-genitive-dative'],
  'G.B1.04': ['nouns-possessives'],
  'G.B1.06': ['prepositions-person'],
  'G.B1.08': ['spelling-past-pronouns', 'spelling-commands'],
  'GrammarSystemGuide': ['verbs-fi', 'verbs-first', 'verbs-third', 'verbs-fourth', 'moods-prezumtiv'],
};

function layer(id: string): RuleLink['layer'] {
  if (id.startsWith('G.')) return 'deep';
  if (id.startsWith('ACA.')) return 'academy';
  return id === 'GrammarSystemGuide' ? 'guide' : 'legacy';
}

export const ruleLinks: RuleLink[] = grammarSections.flatMap(({ articles }) =>
  articles.map(({ id, chapterId }): RuleLink => ({
    layer: 'deep', targetId: chapterId, ruleId: id, role: 'introduces',
  })),
);
for (const [targetId, ids] of Object.entries(related)) {
  for (const ruleId of ids) {
    ruleLinks.push({ layer: layer(targetId), targetId, ruleId, role: 'uses' });
  }
}

export function ruleIdsForMaterial(id: string): string[] {
  return ruleLinks.filter(link => link.targetId === id).map(link => link.ruleId);
}

export function materialsForRule(id: string): RuleLink[] {
  return ruleLinks.filter(link => link.ruleId === id);
}
