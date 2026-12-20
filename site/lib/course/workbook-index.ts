// This small map keeps the text and answer keys out of the initial Path bundle.
export const workbookChapters = new Map([
  ['G.A0.09', 'wb-hello'], ['G.A0.10', 'wb-again'], ['G.A0.16', 'wb-cafe'], ['G.A0.17', 'wb-meet'],
  ['G.A1.11', 'wb01'], ['G.A1.06', 'wb02'], ['G.A1.15', 'wb-shop'],
  ['G.A2.08', 'wb03'], ['G.A2.12', 'wb04'], ['G.A2.26', 'wb-trip'],
  ['G.B1.01', 'wb05'], ['G.B1.03', 'wb06'], ['G.B1.08', 'wb07'], ['G.B1.22', 'wb-register'],
  ['G.B2.05', 'wb08'], ['G.B2.02', 'wb09'], ['G.B2.01', 'wb10'], ['G.B2.23', 'wb-deal'],
]);

export function workbookCount(level: string) {
  return [...workbookChapters.keys()].filter(chapter => chapter.startsWith('G.' + level + '.')).length;
}
