// Verified against 2a77045 by make-draft-keys.mjs. Existing physical steps include retired tasks.
// Same physical queue: preserve the historical storage identity.
export const learnerDraftKeys = new Map<string, [hash: string, length: number, draftHash: string, draftLength: number]>([
  ['G.A0.01', ['f14c99dd', 54690, '2bff43cc', 51687]],
  ['G.A1.01', ['d29262f9', 89382, 'e15bf670', 55421]],
  ['G.A1.02', ['c810fc91', 87514, 'c045eada', 56713]],
  ['G.A1.03', ['89cdfdec', 90945, '6ba0af06', 57051]],
  ['G.A1.25', ['c987aecf', 68780, '22a6f06c', 42157]],
  ['G.A1.04', ['d436ec65', 84551, '1c97bf9', 53919]],
  ['G.A1.05', ['abec0375', 113756, '9c1a6367', 63420]],
  ['G.A1.06', ['a9ffa8f', 130422, '3c6d8e7b', 74440]],
  ['G.A1.07', ['9bb079aa', 84601, 'b724e9cb', 53874]],
  ['G.A1.08', ['d50b571c', 90616, '94748390', 56482]],
  ['G.A1.09', ['5c6bd3d0', 89436, '59380389', 56246]],
  ['G.A1.10', ['264b1369', 190217, 'ab5d8c8d', 104878]],
  ['G.A1.11', ['2f9a9f71', 143275, 'a7410daa', 81335]],
  ['G.A1.12', ['103d5e6e', 89663, '64166a4a', 56516]],
  ['G.A1.13', ['fb4c369d', 88464, 'a8eb9d8c', 55818]],
  ['G.A1.14', ['676f039', 95504, '67d2a814', 59855]],
  ['G.A1.15', ['47976b6e', 86333, 'd0a3fe03', 56648]],
  ['G.A1.16', ['4bd592d9', 81493, '336d0f5d', 53382]],
  ['G.A1.17', ['fb567699', 93199, '98b0d7b1', 58095]],
  ['G.A1.18', ['7dcce4b6', 88062, 'ca2e4a38', 54773]],
  ['G.A1.19', ['b68ddfd7', 101151, 'd19c52bc', 65571]],
  ['G.A1.20', ['c95ca11', 87624, '7ca882b5', 54814]],
  ['G.A1.21', ['7f2d849a', 85348, '43d35693', 55196]],
  ['G.A1.22', ['911196c0', 82833, '26e95cc0', 54221]],
  ['G.A1.26', ['3f04941e', 63565, '245b7f89', 39244]],
  ['G.A1.23', ['40ea728b', 86661, '59cef465', 55674]],
  ['G.A1.24', ['7d4f2de0', 103400, '1555a091', 64658]],
  ['G.B1.15', ['3d6ce190', 85226, '1853694a', 81991]],
]);

// Appended practice: preserve the old key as a predecessor, never alias the current key.
export const learnerEditions = new Map<string, [oldHash: string, oldLength: number, newHash: string, newLength: number, oldSteps: number]>([
  ['G.A0.02', ['7d31e696', 47724, '31c64fb9', 53263, 23]],
  ['G.A0.03', ['330a4dba', 46029, '4c0f697f', 53727, 23]],
  ['G.A0.04', ['2df014d5', 43760, 'f31c408e', 49781, 23]],
  ['G.A0.05', ['96bae309', 46891, '3d133929', 54282, 23]],
  ['G.A0.06', ['386e00f6', 52080, '4a80c2a6', 57256, 23]],
  ['G.A0.07', ['647e9ac', 54059, '62210b16', 64762, 23]],
]);
