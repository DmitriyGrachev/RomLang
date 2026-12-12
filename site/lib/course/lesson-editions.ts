// Only pairs with a verified unchanged prefix of lesson steps can share a draft.
// Reproduce from 60bc5af with docs/audits/2026-12-12-stage4/verify.mjs.
type Edition = [oldHash: string, oldLength: number, newHash: string, newLength: number, oldSteps: number];
export const lessonEditions = new Map<string, Edition>([
  ['G.A1.11', ['7c5c343e', 72155, 'da5a4a72', 81229, 26]],
  ['G.A2.03', ['14ba0ce6', 72023, 'a395641d', 76341, 19]],
  ['G.A2.11', ['e8d0524a', 71016, '92805866', 78587, 19]],
  ['G.A2.14', ['1c2ecd62', 75596, '687c506a', 83404, 19]],
  ['G.B1.07', ['20da2e76', 76747, 'fdf68661', 84590, 19]],
  ['G.B1.10', ['87a7a839', 89718, '2ea99dcb', 93482, 19]],
  ['G.B1.13', ['3ab43a4', 82149, '849be9df', 86601, 19]],
  ['G.B1.18', ['17b552c9', 92830, '2a29d54b', 97404, 19]],
  ['G.B1.19', ['8a922226', 103948, 'e589befc', 112432, 19]],
  ['G.B2.11', ['5f88765b', 83287, '93655976', 86568, 27]],
  ['G.B2.12', ['2ba60e7e', 97934, '736160d9', 117395, 27]],
  ['G.B2.13', ['773cf45c', 90564, '1509d19a', 97816, 27]],
  ['G.B2.15', ['9707b405', 88606, 'e46883d4', 92368, 27]],
  ['G.B2.26', ['8f3386ae', 98649, '64acab4e', 100950, 27]],
]);
