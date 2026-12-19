// Verified against 2a77045 by make-draft-keys.mjs. Existing physical steps include retired tasks.
// Same physical queue: preserve the historical storage identity.
export const learnerDraftKeys = new Map<string, [hash: string, length: number, draftHash: string, draftLength: number]>([
  ['G.A0.01', ['f14c99dd', 54690, '2bff43cc', 51687]],
  ['G.A1.01', ['39661a47', 59473, 'e15bf670', 55421]],
  ['G.A1.02', ['6b047cc1', 60304, 'c045eada', 56713]],
  ['G.A1.03', ['d2c7b32c', 60030, '6ba0af06', 57051]],
  ['G.A1.25', ['1d570fa9', 46127, '22a6f06c', 42157]],
  ['G.A1.04', ['4be687a6', 58352, '1c97bf9', 53919]],
  ['G.A1.05', ['4a7ba206', 66691, '9c1a6367', 63420]],
  ['G.A1.06', ['bd2f2faf', 77884, '3c6d8e7b', 74440]],
  ['G.A1.07', ['d71a6aa6', 57818, 'b724e9cb', 53874]],
  ['G.A1.08', ['7ccabdf0', 60096, '94748390', 56482]],
  ['G.A1.09', ['c8aa1ff4', 59413, '59380389', 56246]],
  ['G.A1.10', ['fe7f0502', 111211, 'ab5d8c8d', 104878]],
  ['G.A1.11', ['86d6c43c', 86147, 'a7410daa', 81335]],
  ['G.A1.12', ['edbf91dd', 59812, '64166a4a', 56516]],
  ['G.A1.13', ['3211b69d', 59243, 'a8eb9d8c', 55818]],
  ['G.A1.14', ['501d9653', 63158, '67d2a814', 59855]],
  ['G.A1.15', ['6963f10a', 59947, 'd0a3fe03', 56648]],
  ['G.A1.16', ['af0dfc34', 56527, '336d0f5d', 53382]],
  ['G.A1.17', ['436e2de0', 61287, '98b0d7b1', 58095]],
  ['G.A1.18', ['2bc7819b', 58202, 'ca2e4a38', 54773]],
  ['G.A1.19', ['672da1e0', 69004, 'd19c52bc', 65571]],
  ['G.A1.20', ['eb6963f3', 58223, '7ca882b5', 54814]],
  ['G.A1.21', ['a0a38301', 59400, '43d35693', 55196]],
  ['G.A1.22', ['7e883520', 57789, '26e95cc0', 54221]],
  ['G.A1.26', ['4b167ad0', 42582, '245b7f89', 39244]],
  ['G.A1.23', ['bd33cfcf', 58958, '59cef465', 55674]],
  ['G.A1.24', ['7d2bf644', 70862, '1555a091', 64658]],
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
