import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test, type TestContext } from "node:test";
import {
  clipIdentity, clipUrl, courseSpeech, normalizeSpeech, type Pace,
} from "../lib/course/audio-manifest.ts";
import {
  buildManifest, checkBuild, collect, inspectOpus, inventory, levels, outputManifest, sha, voiceProfile,
} from "../scripts/build-audio-manifest.mjs";
import {
  blindTrial, budget, executeBatch, generate, pilotClips,
} from "../scripts/generate-audio.mjs";

const profile = voiceProfile("google");
function sandbox(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "romlang-audio-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

// Три искусственные страницы с корректными CRC, без речевых данных.
function page(seq: number, data: Buffer) {
  const bytes = Buffer.alloc(28 + data.length);
  bytes.write("OggS");
  bytes[5] = [2, 0, 4][seq];
  bytes.writeUInt32LE(seq, 18);
  if (seq === 2) bytes.writeBigUInt64LE(BigInt(48000), 6);
  bytes[26] = 1;
  bytes[27] = data.length;
  data.copy(bytes, 28);
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 24;
    for (let bit = 0; bit < 8; bit++) crc = (crc << 1) ^ (crc < 0 ? 0x04c11db7 : 0);
  }
  bytes.writeUInt32LE(crc >>> 0, 22);
  return bytes;
}

function placeholder() {
  const head = Buffer.alloc(19);
  head.write("OpusHead");
  head[8] = head[9] = 1;
  return Buffer.concat([page(0, head), page(1, Buffer.from("OpusTags")), page(2, Buffer.from("stub"))]);
}

test("NFC, пробелы, темп и все параметры голоса участвуют в идентичности клипа", () => {
  assert.equal(normalizeSpeech(" Buna\u0306 \n ziua! "), "Bună ziua!");
  const hash = (text: string, pace: Pace = "normal") => sha(clipIdentity(text, profile, pace));
  const key = hash("Bună ziua!");
  assert.equal(hash(" Buna\u0306 \n ziua! "), key);
  for (const text of ["Bună ziua?", "bună ziua!", "Buna ziua!"]) assert.notEqual(hash(text), key);
  assert.notEqual(hash("Bună ziua!", "slow"), key);
  for (const field of Object.keys(profile)) {
    assert.notEqual(sha(clipIdentity("Bună ziua!", { ...profile, [field]: "v2" })), key);
  }
  assert.equal(clipUrl(key), "/audio/v1/" + key.slice(0, 2) + "/" + key + ".ogg");
  assert.throws(() => clipUrl("../recordings"));
  for (const text of ["ţară", "Şi", "Ana ___", "Nu / Da", "CA-să", "Mariaesteaici", "мар", "<i>Ana</i>"]) {
    assert.equal(courseSpeech(text), undefined);
  }
});

test("опись собрана только из учебных полей, сверены сценарии и сохранены источники", () => {
  const clips = collect(profile, levels);
  const fields = new Set<string>();
  for (const clip of clips) {
    for (const origin of clip.origins) {
      assert.ok(origin.level && origin.id && origin.file);
      fields.add(origin.field.split(".")[0]);
      assert.doesNotMatch(origin.file, /recovery|editions|recordings/);
    }
  }
  for (const name of ["examples", "vocabulary", "contrasts", "listening", "answers", "prompt", "lemma",
    "cardForms", "cardSenses", "phrases", "transfer", "theory"]) assert.ok(fields.has(name), name);
  assert.ok(clips.some(c => c.spokenText === "bună" && c.origins.some((o: { fragment?: string }) => o.fragment === "ă")));
  assert.ok(clips.some(c => c.origins.some((o: { cueId?: string }) => o.cueId?.startsWith("G.A0.01.main."))));
  assert.ok(!clips.some(c => /Mariaesteaici|Ea este douăzeci de ani|^Ana:/.test(c.spokenText)));
});

test("проверка готовности, закрытый манифест, открытый индекс и повторный запуск", async t => {
  const root = sandbox(t);
  const { add, clips } = inventory(profile);
  add(" Bună  ziua! ", { id: "private-answer" });
  add("Bună ziua!", { id: "second" });
  add("Bună ziua!", { id: "third" }, "slow");
  assert.equal(clips.size, 2);
  const list = [...clips.values()];
  const missing = buildManifest(list, profile, root);
  outputManifest(missing.paths, false);
  outputManifest(missing.paths, true);
  assert.deepEqual(JSON.parse(readFileSync(join(root, "public/audio/v1/index.json"), "utf8")), { shards: [] });
  let calls = 0;
  const args = { root, work: join(root, "work"), clips: list.slice(0, 1),
    price: 4, spent: 0, maximum: 20, synthesize: () => { calls++; return placeholder(); } };
  assert.equal(await executeBatch(args), 1);
  assert.equal(await executeBatch(args), 0);
  assert.equal(await executeBatch({ ...args, pilotRoot: root, root: join(root, "approved") }), 1);
  assert.equal(calls, 1);
  const built = buildManifest(list, profile, root);
  assert.deepEqual(built.records.map((c: { status: string }) => c.status), ["ready", "missing"]);
  assert.throws(() => outputManifest(built.paths, true), /Пересобери/);
  outputManifest(built.paths, false);
  outputManifest(buildManifest(list, profile, root).paths, true);
  cpSync(join(root, "public"), join(root, "dist/client"), { recursive: true });
  assert.deepEqual(checkBuild(built, root), { files: 3, bytes: placeholder().length });
  writeFileSync(join(root, "dist/client", list[0].url), "broken");
  assert.throws(() => checkBuild(built, root), /клип в сборке/);
  for (const [file, contents] of built.paths) {
    if (basename(file) !== "manifest-v1.json") assert.doesNotMatch(contents, /Bună|private-answer|origins|slow|recordings/);
  }
  const broken = placeholder();
  broken[broken.length - 1] ^= 1;
  assert.throws(() => inspectOpus(broken));
  writeFileSync(join(root, "audio/receipts", list[0].key + ".json"), JSON.stringify({ key: list[0].key }));
  assert.throws(() => buildManifest(list, profile, root), /сумма/);
  assert.throws(() => buildManifest([{ ...list[0], spokenText: "Da" }], profile, root), /ключ/);
});

test("dry-run и отказы без D2 ничего не синтезируют и не выводят секреты", async t => {
  const request = t.mock.method(globalThis, "fetch", () => { throw new Error("Сеть запрещена"); });
  const google = ["--provider", "google", "--sample", "20"];
  assert.match(await generate(google, {}), /Dry-run.*0\/20.*343/);
  assert.match(await generate(["--provider", "azure", "--sample", "20", "--dry-run"], {}), /Нет подтверждённого тарифа/);
  await assert.rejects(generate([...google, "--execute"], {}), /D2/);
  await assert.rejects(generate([...google, "--execute", "--dry-run"], {}), /режим/);
  await assert.rejects(generate(["--provider", "openai"], {}), /тарифа/);
  await assert.rejects(generate(["--token=mock-secret"], {}), error => !String(error).includes("mock-secret"));
  assert.equal(request.mock.callCount(), 0);
  const trial = blindTrial([profile, voiceProfile("azure")]);
  assert.equal(trial.scores.length, 40);
  assert.equal(new Set(Object.values(trial.answers)).size, 40);
  assert.doesNotMatch(JSON.stringify(trial.scores), /google|azure|Alina|Wavenet/);
});

test("бюджет учитывает прошлые партии и блокирует повтор при неопределённом списании", async t => {
  const root = sandbox(t);
  const clips = pilotClips(profile);
  for (const price of [0, -1, NaN, undefined]) assert.throws(() => budget(clips, price, 0, 20));
  assert.throws(() => budget(clips, 4, 0, 21));
  let calls = 0;
  const args = { root, work: join(root, "work"), clips: clips.slice(0, 1),
    price: 4, spent: 19.99996, maximum: 20, synthesize: () => { calls++; return placeholder(); } };
  await executeBatch(args);
  await assert.rejects(executeBatch({ ...args, clips }), /бюджет/);
  assert.equal(calls, 1);
  await assert.rejects(executeBatch({ ...args, spent: 0, clips, synthesize() { throw new Error("сбой"); } }), /сбой/);
  await assert.rejects(executeBatch({ ...args, spent: 0, clips }), /списание/);
  assert.equal(calls, 1);
});
