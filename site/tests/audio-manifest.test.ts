import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test, type TestContext } from "node:test";
import {
  clipIdentity, clipUrl, courseSpeech, lessonExampleSpeech, normalizeSpeech, type Pace,
} from "../lib/course/audio-manifest.ts";
import { romanianMap } from "../lib/course/romanian-map.ts";
import {
  buildManifest, checkBuild, collect, collectExercises, inspectOpus, inventory, levels, outputManifest, sha, voiceProfile,
} from "../scripts/build-audio-manifest.mjs";
import {
  blindTrial, budget, executeBatch, generate, pilotClips, saveTrial,
} from "../scripts/generate-audio.mjs";

import retired from "../content/deep/retired.json" with { type: "json" };
import missions from "../content/phrase-missions.json" with { type: "json" };
import cues from "../content/deep/listening-cues.json" with { type: "json" };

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

function placeholder(payload = "stub") {
  const head = Buffer.alloc(19);
  head.write("OpusHead");
  head[8] = head[9] = 1;
  return Buffer.concat([page(0, head), page(1, Buffer.from("OpusTags")), page(2, Buffer.from(payload))]);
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

test("карта румынского: все 22 примера имеют источник, обычный темп и уровень главы", () => {
  const file = "lib/course/romanian-map.ts";
  const expected = romanianMap.flatMap(({ chapterId: id, examples }, i) =>
    examples.map(({ ro }, j) => ({
      level: id.split(".")[1], id, field: `romanianMap.${i}.examples.${j}.ro`, text: ro,
    })));
  assert.equal(expected.length, 22);
  for (const selected of [levels, ["A0"]]) {
    const sources = new Map<string, { level: string; id: string; text: string }>();
    for (const clip of collect(voiceProfile(), selected)) {
      for (const origin of clip.origins) {
        if (origin.file !== file) continue;
        assert.equal(clip.pace, "normal");
        assert.equal(clip.textHash, sha(clip.spokenText));
        assert.ok(!sources.has(origin.field));
        sources.set(origin.field, { level: origin.level, id: origin.id, text: clip.spokenText });
      }
    }
    const included = expected.filter(item => selected.includes(item.level));
    assert.equal(sources.size, included.length);
    for (const { field, level, id, text } of included) {
      assert.deepEqual(sources.get(field), { level, id, text }, field);
    }
  }
});

test("пометы ударения разрешены только целиком в проверенных примерах", () => {
  for (const text of ["CA", "FEA", "A-ce-le", "a-CE-le", "MO-de-le", "mo-DE-le", "ca-FEA!",
    "Beau ca-FEA.", "CO-pil", "CA-SA", "CA-să / ca-FEA", "CA-să ___", "Mariaesteaici"]) {
    assert.equal(lessonExampleSpeech(text), undefined, text);
  }
  assert.equal(lessonExampleSpeech("Dați-mi-le!"), "Dați-mi-le!");
  assert.equal(courseSpeech("CA-să"), undefined);
  const { add, clips } = inventory(profile);
  add("CA-să", { field: "answers.0" });
  assert.equal(clips.size, 0);
});

test("в описи целое слово не дублирует окончание, а фрагмент дополняется до слова", () => {
  const { add, clips } = inventory(profile);
  collectExercises(add, [
    { id: "sky", prompt: "Напишите слово целиком: __r", answers: ["cer"] },
    { id: "boots", prompt: "Восстановите слово целиком: ___te", answers: ["ghete"] },
    { id: "hello", prompt: "Вставьте фрагмент: bun___", answers: ["ă"] },
  ], {}, new Set());
  const answers = [...clips.values()].flatMap(clip => clip.origins
    .filter((o: { field: string }) => o.field === "answers.0")
    .map((o: { id: string; fragment?: string }) => [o.id, clip.spokenText, o.fragment]));
  assert.deepEqual(answers, [["sky", "cer", undefined], ["boots", "ghete", undefined], ["hello", "bună", "ă"]]);
});

test("опись собрана только из учебных полей, сверены сценарии и сохранены источники", () => {
  const clips = collect(profile, levels);
  const excluded = new Set(retired);
  const silentPrompts = new Set<string>();
  for (const level of levels) {
    const chapters = JSON.parse(readFileSync(new URL(`../content/deep/${level}.json`, import.meta.url), "utf8"));
    for (const chapter of chapters) {
      for (const exercise of chapter.exercises) {
        if (exercise.kind === "edit" || exercise.kind === "explain") silentPrompts.add(exercise.id);
      }
    }
  }
  const sources = new Map<string, string>();
  const fields = new Set<string>();
  for (const clip of clips) {
    for (const origin of clip.origins) {
      assert.ok(origin.level && origin.id && origin.file);
      assert.ok(!excluded.has(origin.id), origin.id);
      if (origin.field === "prompt") assert.ok(!silentPrompts.has(origin.id), origin.id);
      if (origin.cueId || origin.file === "phrase-missions" || origin.field === "answers.0") {
        const key = origin.cueId ?? origin.id + ":" + origin.field;
        assert.ok(!sources.has(key), key);
        sources.set(key, clip.spokenText);
      }
      fields.add(origin.field.split(".")[0]);
      assert.doesNotMatch(origin.file, /recovery|editions|recordings/);
    }
  }
  for (const name of ["examples", "brief", "vocabulary", "contrasts", "listening", "answers", "prompt", "lemma",
    "cardForms", "cardSenses", "phrases", "transfer", "theory"]) assert.ok(fields.has(name), name);
  for (const [id, word] of [["G.A0.05.practice.cer", "cer"], ["G.A0.05.retention.ghete", "ghete"],
    ["G.A0.09.practice.02", "Bună ziua!"], ["G.A0.20.retention.01", "Acum nu vă aud deloc."]]) {
    assert.equal(sources.get(id + ":answers.0"), word);
  }
  for (const [id, mission] of Object.entries(missions)) {
    assert.equal(sources.get(id + ":ro"), normalizeSpeech(mission.ro), id);
  }
  assert.equal(Object.keys(cues).length, 312);
  for (const scenario of Object.values(cues)) {
    for (const cue of scenario.cues) assert.equal(sources.get(cue.id), normalizeSpeech(cue.text), cue.id);
  }
  assert.ok(!clips.some(c => /^(cerr|ghetete)$/.test(c.spokenText)));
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
  for (const option of ["--voice=", "--model=", "--voice= ", "--model= "]) {
    await assert.rejects(generate([...google, option, "--execute"], {}), /подтверждённого тарифа/);
  }
  await assert.rejects(generate(["--provider", "openai"], {}), /тарифа/);
  await assert.rejects(generate(["--token=mock-secret"], {}), error => !String(error).includes("mock-secret"));
  assert.equal(request.mock.callCount(), 0);
  const trial = blindTrial([profile, voiceProfile("azure")]);
  assert.equal(trial.scores.length, 40);
  assert.equal(new Set(Object.values(trial.answers)).size, 40);
  assert.doesNotMatch(JSON.stringify(trial.scores), /google|azure|Alina|Wavenet/);
});

test("ошибки разбора параметров описи не раскрывают позиционные аргументы и неизвестные ключи", () => {
  const marker = "I8_PUBLIC_MARKER";
  for (const arg of [marker, "--unknown=" + marker]) {
    const result = spawnSync(process.execPath, ["scripts/build-audio-manifest.mjs", "--dry-run", arg], {
      cwd: join(import.meta.dirname, ".."), encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Проверь параметры/);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(marker));
  }
});

test("рабочая запись пилота объединяет полные профили и переносит оценки по ключу клипа", async t => {
  const work = sandbox(t);
  const root = join(work, "pilot");
  const other = voiceProfile("azure");
  const read = (file: string) => JSON.parse(readFileSync(join(work, file), "utf8"));
  const args = { work, root, price: 4, spent: 0, maximum: 20, synthesize: (clip: { key: string }) => placeholder(clip.key) };
  await executeBatch({ ...args, clips: pilotClips(profile) });
  saveTrial(work, root, profile);
  const answers = read("answers.json");
  const rows = read("trial/scores.json");
  assert.equal(rows.length, 20);
  const grades = new Map<string, number>();
  for (const [i, row] of rows.entries()) {
    row.ясность = 1 + i % 5;
    grades.set(answers[row.id], row.ясность);
  }
  writeFileSync(join(work, "trial/scores.json"), JSON.stringify(rows));
  const cost = { provider: "google", usd: 0.01 };
  writeFileSync(join(work, "actual-cost.json"), JSON.stringify(cost));
  await executeBatch({ ...args, clips: pilotClips(other).slice(0, 1) });
  saveTrial(work, root, profile);
  assert.deepEqual(read("trial/scores.json"), rows);
  await executeBatch({ ...args, clips: pilotClips(other) });
  saveTrial(work, root, other);
  const combined = read("trial/scores.json");
  const keys = read("answers.json");
  assert.equal(combined.length, 40);
  assert.doesNotMatch(JSON.stringify(combined), /google|azure|Alina|Wavenet/);
  assert.deepEqual(new Set(Object.values(keys)), new Set([...pilotClips(profile), ...pilotClips(other)].map(c => c.key)));
  for (const row of combined) {
    assert.equal(row.ясность, grades.get(keys[row.id]) ?? "");
    assert.deepEqual(readFileSync(join(work, "trial", row.id + ".ogg")), placeholder(keys[row.id]));
  }
  saveTrial(work, root, profile);
  assert.deepEqual(read("answers.json"), keys);
  assert.deepEqual(read("trial/scores.json"), combined);
  assert.deepEqual(read("actual-cost.json"), cost);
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
