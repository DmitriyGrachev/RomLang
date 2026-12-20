import members from './lesson-members.json' with {type: 'json'};
import type {StudyLevel} from './deep-types.ts';

// The first release used custom IDs. Keep all existing bookmarks and deep links.
const originalIds = new Map([
  ['G.A0.09', 'wb-hello'], ['G.A0.10', 'wb-again'], ['G.A0.16', 'wb-cafe'], ['G.A0.17', 'wb-meet'],
  ['G.A1.11', 'wb01'], ['G.A1.06', 'wb02'], ['G.A1.15', 'wb-shop'],
  ['G.A2.08', 'wb03'], ['G.A2.12', 'wb04'], ['G.A2.26', 'wb-trip'],
  ['G.B1.01', 'wb05'], ['G.B1.03', 'wb06'], ['G.B1.08', 'wb07'], ['G.B1.22', 'wb-register'],
  ['G.B2.05', 'wb08'], ['G.B2.02', 'wb09'], ['G.B2.01', 'wb10'], ['G.B2.23', 'wb-deal'],
]);

// The lesson membership index omits the eight optional A0 reading chapters.
const ids = [...Object.keys(members).filter(id => id.startsWith('G.')),
  ...Array.from({length: 8}, (_, i) => 'G.A0.0' + (i + 1))];

export const workbookChapters = new Map(ids.map(id => [
  id, originalIds.get(id) ?? 'wb-' + id.slice(2).toLowerCase().replace('.', '-'),
]));

export const bookLevels = ['A0', 'A1', 'A2', 'B1', 'B2'] as const;

export function workbookLevel(id?: string): StudyLevel | undefined {
  if (!id) return 'A0';
  return bookLevels.find(level => level === id) ??
    [...workbookChapters].find(([, workbookId]) => workbookId === id)?.[0].split('.')[1] as StudyLevel | undefined;
}

export function workbookCount(level: string) {
  return [...workbookChapters.keys()].filter(chapter => chapter.startsWith('G.' + level + '.')).length;
}
