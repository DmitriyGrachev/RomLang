// Only pairs with a verified unchanged prefix of lesson steps can share a draft.
// Reproduce from 60bc5af with docs/audits/2026-12-12-stage4/verify.mjs.
type Edition = [oldHash: string, oldLength: number, newHash: string, newLength: number, oldSteps: number];
export const stageFourEditions = new Map<string, Edition>([
  ['G.A1.11', ['7c5c343e', 72155, 'a7410daa', 81335, 26]],
  ['G.A2.03', ['14ba0ce6', 72023, 'a395641d', 76341, 19]],
  ['G.A2.11', ['e8d0524a', 71016, '4d335c61', 78898, 19]],
  ['G.A2.14', ['1c2ecd62', 75596, '736298d6', 83409, 19]],
  ['G.B1.07', ['20da2e76', 76747, '307d4bd1', 84708, 19]],
  ['G.B1.10', ['87a7a839', 89718, 'da75b2c1', 93643, 19]],
  ['G.B1.13', ['3ab43a4', 82149, 'ed8e819e', 86632, 19]],
  ['G.B1.18', ['17b552c9', 92830, 'eec13ef6', 97440, 19]],
  ['G.B1.19', ['8a922226', 103948, '4a54eccd', 112405, 19]],
  ['G.B2.11', ['5f88765b', 83287, 'b0f5987a', 86621, 27]],
  ['G.B2.12', ['2ba60e7e', 97934, '7d1b6c9c', 117549, 27]],
  ['G.B2.13', ['773cf45c', 90564, 'd830a160', 98184, 27]],
  ['G.B2.15', ['9707b405', 88606, 'e46883d4', 92368, 27]],
  ['G.B2.26', ['8f3386ae', 98649, '64acab4e', 100950, 27]],
]);

// Each entry starts at the immediately preceding bundle. Keep the earlier
// edge as well so an offline learner can skip a release.
export const stageFiveEditions = new Map<string, Edition>([
]);

export const lessonEditions = new Map([...stageFourEditions, ...stageFiveEditions]);
