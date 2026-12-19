import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildCatalog, buildCues } from "../scripts/build-listening-cues.mjs";

test("ID зависит от сценария, говорящего, текста и номера точного повтора", () => {
  const key = "G.B1.01.main";
  const script = "Ștefan: Da.\nAna-Maria: Da.\nȘtefan: Da.";
  const original = buildCues(key, script, "slow");
  assert.deepEqual(original, buildCues(key, script, "slow"));
  const ids = original.map(cue => cue.id);
  assert.equal(new Set(ids).size, 3);
  const updated = buildCues(key, "Ana: Când?\n" + script, "brisk");
  assert.deepEqual(updated.slice(1).map(cue => cue.id), ids);
  assert.ok(updated.every(cue => cue.pace === "brisk"));
  assert.equal(updated[2].speaker, "Ana-Maria");
  assert.equal(updated[2].text, "Da.");
  assert.notEqual(buildCues("G.B1.01.transfer", script)[0].id, ids[0]);
  const edited = buildCues(key, script.replace("Da.", "Nu."));
  assert.ok(!ids.includes(edited[2].id));
  for (const broken of ["Ana Maria: Da.\nDan: Nu.", "Da.\nDan: Nu.", "Dan: Da.\nDan: Nu.",
    "Ana: Da.\nDan: Nu.\nIoana: Da.\nPaul: Nu."]) assert.throws(() => buildCues(key, broken));
});

test("Цитаты, время и абзацы монолога сохраняются", () => {
  const text = "Ana spune: „Paul: Da.”\nLa 10:30 plecăm.";
  const cues = buildCues("G.A1.01.main", text);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].text, text);
  assert.equal(cues[0].speaker, "Narrator");
  assert.throws(() => buildCues("G.B1.01.main", "Ana: Da.\nPaul: "));
});

test("Каталог охватывает все сценарии и учитывает старую разметку", () => {
  const catalog = buildCatalog();
  const keys = Object.keys(catalog);
  const previous: string[] = [];
  const added: string[] = [];
  for (const [level, count] of Object.entries({ A0: 20, A1: 26, A2: 35, B1: 35, B2: 40 })) {
    for (let n = 1; n <= count; n++) {
      const id = `G.${level}.${String(n).padStart(2, "0")}`;
      const group = level === "A0" && n >= 9 ? added : previous;
      group.push(id + ".main", id + ".transfer");
    }
  }
  assert.equal(previous.length, 288);
  assert.equal(added.length, 24);
  assert.equal(keys.length, 312);
  for (const key of [...previous, ...added]) assert.ok(catalog[key]?.cues.length, key);
  assert.deepEqual(catalog["G.A0.01.main"].cues.map((cue: { speaker: string }) => cue.speaker),
    ["Ana", "Dan", "Ana", "Dan", "Ana"]);
  assert.deepEqual(catalog["G.A0.01.transfer"].speakers, ["Paul", "Irina"]);
  assert.deepEqual(catalog["G.B2.34.main"].speakers, ["Reporter", "Ana"]);
  assert.deepEqual(catalog["G.B2.34.transfer"].speakers, ["Ioana", "Andrei"]);
  assert.deepEqual(catalog["G.B2.35.transfer"].speakers, ["Victor", "Mara"]);
  assert.deepEqual(catalog["G.B2.37.transfer"].speakers, ["Paul", "Ana"]);
  assert.equal(catalog["G.B2.38.main"].cues.length, 1);
});
