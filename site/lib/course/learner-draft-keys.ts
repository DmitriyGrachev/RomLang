// Verified against 2a77045 by make-draft-keys.mjs. Existing physical steps include retired tasks.
// Same physical queue: preserve the historical storage identity.
export const learnerDraftKeys = new Map<string, [hash: string, length: number, draftHash: string, draftLength: number]>([
  ['G.A0.01', ['f14c99dd', 54690, '2bff43cc', 51687]],
  ['G.A1.01', ['9398ff82', 56801, 'e15bf670', 55421]],
  ['G.A1.02', ['56f04cc', 57974, 'c045eada', 56713]],
  ['G.A1.03', ['4eb8931e', 57799, '6ba0af06', 57051]],
  ['G.A1.25', ['51698990', 43424, '22a6f06c', 42157]],
  ['G.A1.04', ['906a4bc3', 56026, '1c97bf9', 53919]],
  ['G.A1.05', ['d18e78c6', 64221, '9c1a6367', 63420]],
  ['G.A1.06', ['5de8953e', 75337, '3c6d8e7b', 74440]],
  ['G.A1.07', ['7e929b49', 55390, 'b724e9cb', 53874]],
  ['G.A1.08', ['9a48f50e', 57293, '94748390', 56482]],
  ['G.A1.09', ['1212364d', 56955, '59380389', 56246]],
  ['G.A1.10', ['9ab70609', 106463, 'ab5d8c8d', 104878]],
  ['G.A1.11', ['d0dbb6fa', 82211, 'a7410daa', 81335]],
  ['G.A1.12', ['36315863', 57301, '64166a4a', 56516]],
  ['G.A1.13', ['787fd1dc', 56691, 'a8eb9d8c', 55818]],
  ['G.A1.14', ['c76fb3e9', 60649, '67d2a814', 59855]],
  ['G.A1.15', ['609dcc03', 57522, 'd0a3fe03', 56648]],
  ['G.A1.16', ['e29dab38', 54147, '336d0f5d', 53382]],
  ['G.A1.17', ['837aef5b', 58902, '98b0d7b1', 58095]],
  ['G.A1.18', ['c87175ab', 55711, 'ca2e4a38', 54773]],
  ['G.A1.19', ['5c659b94', 66533, 'd19c52bc', 65571]],
  ['G.A1.20', ['66c9dedf', 55722, '7ca882b5', 54814]],
  ['G.A1.21', ['43615ff6', 56694, '43d35693', 55196]],
  ['G.A1.22', ['7febe834', 55136, '26e95cc0', 54221]],
  ['G.A1.26', ['3838c39b', 40177, '245b7f89', 39244]],
  ['G.A1.23', ['68b0ec2c', 56490, '59cef465', 55674]],
  ['G.A1.24', ['9b3c3fe4', 68385, '1555a091', 64658]],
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
