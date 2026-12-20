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
  ['G.A1.06', ['b219ba5', 70186, '3c6d8e7b', 74440, 26]],
  ['G.A1.10', ['b91d01cd', 97290, 'ab5d8c8d', 104878, 30]],
  ['G.A1.14', ['4e42a01a', 55758, '67d2a814', 59855, 23]],
  ['G.A1.19', ['e3064ef9', 61473, 'd19c52bc', 65571, 23]],
  ['G.A1.24', ['9d64380a', 60685, '1555a091', 64658, 23]],
  ['G.A2.09', ['e20135ff', 84860, '55ccc2c8', 94757, 22]],
  ['G.A2.12', ['4bc27471', 81816, 'cd2978da', 85554, 19]],
  ['G.A2.14', ['736298d6', 83409, '20d54b0f', 87433, 21]],
  ['G.A2.16', ['409592a3', 78858, 'e5e26e96', 94378, 19]],
  ['G.A2.20', ['ec35df58', 78749, '1e288aba', 93747, 19]],
  ['G.A2.22', ['3f6116a5', 83419, '1f6fc21a', 102733, 19]],
  ['G.B1.01', ['6bf8e00b', 84462, '2685b59d', 91853, 19]],
  ['G.B1.02', ['a04d07cc', 89348, '8cf1e8b5', 110402, 19]],
  ['G.B1.05', ['56881d03', 82029, 'acf20625', 87795, 19]],
  ['G.B1.07', ['307d4bd1', 84708, 'b9d7a9a', 88814, 23]],
  ['G.B1.14', ['ecff6fda', 87794, 'cac9995', 92131, 19]],
  ['G.B1.16', ['22b5f75d', 96246, '3fed42c3', 101661, 19]],
  ['G.B1.17', ['5c260a2a', 110339, 'cf470fbe', 125563, 19]],
  ['G.B1.18', ['eec13ef6', 97440, '8ded27f2', 108500, 21]],
  ['G.B1.20', ['20c330ea', 102795, '946e1a0d', 130081, 19]],
  ['G.B1.21', ['aa45fd92', 94905, 'e23c269e', 99792, 19]],
  ['G.B1.22', ['282c7c7c', 90087, '35403df8', 94073, 19]],
  ['G.B1.25', ['7f729bdd', 82799, '15290f73', 87310, 19]],
  ['G.B2.33', ['705310b5', 63010, '75d84704', 70142, 27]],
  ['G.B2.10', ['e20ade87', 80104, '4317d681', 103995, 27]],
  ['G.B2.13', ['d830a160', 98184, 'e4c1f71e', 101905, 29]],
  ['G.B2.14', ['98bc1b4b', 85900, 'b75aa0a8', 89688, 27]],
  ['G.B2.15', ['e46883d4', 92368, 'ae5c3bf8', 96719, 28]],
  ['G.B2.18', ['1491d65b', 82987, 'd1c9f055', 86439, 27]],
  ['G.B2.19', ['6f5ad772', 100754, '2f4faebc', 113216, 27]],
  ['G.B2.20', ['1ad9b963', 92647, '16427e52', 101577, 27]],
  ['G.B2.21', ['75b41456', 82013, 'bd2b4295', 86234, 27]],
  ['G.B2.22', ['60e933e9', 85657, 'ce6124d1', 93641, 27]],
  ['G.B2.24', ['6b9b0219', 93244, 'eb92ba9b', 101748, 27]],
  ['G.B2.26', ['64acab4e', 100950, '4dc94ea5', 104835, 29]],
  ['G.B2.28', ['e8f8f7e', 82308, '72f5e564', 86710, 27]],
  ['G.B2.31', ['97bf84dc', 93778, '3009c90b', 97198, 27]],
]);

export const lessonEditions = new Map([...stageFourEditions, ...stageFiveEditions]);

// A change outside the lesson can leave every step identical. Keep its exact
// prior draft identity, including the path back through earlier expansions.
export const equivalentLessons = new Map<string, [hash: string, length: number, draftHash: string, draftLength: number]>([
  ['G.B2.12', ['93e79ae6', 117546, '7d1b6c9c', 117549]], // retention.a207, instruction only
  // Parter is the lowest floor and etajul unu the one above it. Teaching text and translations only.
  ['G.A0.13', ['b9e916d7', 21074, 'd78ef773', 21008]],
  ['G.A0.14', ['f7b9ae7c', 20504, 'a93dd1e6', 20483]],
  ['G.A1.10', ['2e62f25d', 193315, 'ab5d8c8d', 104878]],
  ['G.B1.04', ['de0778a', 84714, '8385f879', 81376]],
  ['G.B1.16', ['78d98abd', 105123, '3fed42c3', 101661]],
  ['G.B1.21', ['2d0221a4', 102340, 'e23c269e', 99792]],
  ['G.B1.33', ['db2f024c', 49188, '9abf9a64', 47629]],
]);
