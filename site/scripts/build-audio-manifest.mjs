import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  audioMime, audioRoot, clipIdentity, clipUrl, courseSpeech, isReadyClip, lessonExampleSpeech, lookupKey, studioCues,
} from "../lib/course/audio-manifest.ts";
import { gapWord } from "../lib/course/gap-word.ts";
import { tableRowSpeech } from "../lib/course/brief-speech.ts";
import { speakablePrompt } from "../lib/course/lesson-chrome.ts";
import { romanianMap } from "../lib/course/romanian-map.ts";
import { buildCues } from "./build-listening-cues.mjs";

export const site = resolve(import.meta.dirname, "..");
export const levels = ["A0", "A1", "A2", "B1", "B2"];
export const sha = value => createHash("sha256").update(value).digest("hex");
const json = file => JSON.parse(readFileSync(file, "utf8"));
const read = name => json(join(site, "content", name + ".json"));

export function selectedLevels(value = levels.join(",")) {
  const list = value.split(",");
  if (list.some(level => !levels.includes(level))) throw new Error("Проверь уровни курса");
  return levels.filter(level => list.includes(level));
}

const profiles = {
  pending: { voices: ["pending"], version: "pending" },
  google: { voices: ["ro-RO-Wavenet-B"], version: "WaveNet-v1" },
  azure: { voices: ["ro-RO-AlinaNeural", "ro-RO-EmilNeural"], version: "Neural-v1" },
};

export function voiceProfile(provider = "pending", voice, model) {
  if (!Object.hasOwn(profiles, provider)) throw new Error("Нет поддерживаемого тарифа и адаптера D2 для поставщика");
  const { voices, version } = profiles[provider];
  if ((voice !== undefined && !voices.includes(voice))
    || (model !== undefined && model !== version)) throw new Error("Голос или модель без подтверждённого тарифа");
  return {
    provider, modelVersion: version, voice: voice ?? voices[0], styleVersion: "plain-v1",
    synthesisRate: 1, format: "ogg-opus", encoderVersion: "native-v1",
  };
}

export const pilotProfiles = Object.entries(profiles).flatMap(([provider, { voices }]) =>
  provider === "pending" ? [] : voices.map(voice => voiceProfile(provider, voice)));

export function inventory(profile) {
  const clips = new Map();
  function add(raw, origin, pace = "normal") {
    if (typeof raw !== "string") return;
    const spokenText = courseSpeech(raw);
    if (!spokenText) return;
    const key = sha(clipIdentity(spokenText, profile, pace));
    if (!clips.has(key)) {
      clips.set(key, {
        key, textHash: sha(spokenText), spokenText, language: "ro-RO", pace,
        mime: audioMime, url: clipUrl(key), status: "missing", origins: [],
      });
    }
    clips.get(key).origins.push({ ...origin, ...(raw === spokenText ? {} : { raw }) });
  }
  return { add, clips };
}

export function collectExercises(add, exercises, source, retired) {
  for (const e of exercises) {
    if (retired.has(e.id)) continue;
    const base = { ...source, id: e.id, edition: sha(JSON.stringify(e)).slice(0, 20) };
    const kind = e.kind;
    if (e.audio) {
      if (!courseSpeech(e.audio) || /^\p{Lu}[\p{L}-]+:/mu.test(e.audio)) throw new Error("Проверь audio " + e.id);
      add(e.audio, { ...base, field: "audio" });
    } else {
      add(speakablePrompt(e.prompt, kind), { ...base, field: "prompt" });
    }
    if (kind === "explain") continue;
    e.answers?.forEach((answer, i) => {
      const word = gapWord(e.prompt, answer);
      add(word ?? answer, { ...base, field: "answers." + i, ...(word ? { fragment: answer } : {}) });
    });
  }
}

function addExample(add, raw, origin) {
  const text = lessonExampleSpeech(raw);
  if (text) add(text, text === raw ? origin : { ...origin, raw });
}

function collectChapters(add, level, catalog, retired) {
  const file = "deep/" + level;
  for (const chapter of read(file)) {
    const source = { level, file, id: chapter.id };
    chapter.examples.forEach((item, i) => addExample(add, item.ro, { ...source, field: "examples." + i + ".ro" }));
    chapter.vocabulary.forEach((item, i) => add(item.ro, { ...source, field: "vocabulary." + i + ".ro" }));
    chapter.contrasts.forEach((pair, i) => {
      for (const side of ["left", "right"]) {
        addExample(add, pair[side].ro, { ...source, field: "contrasts." + i + "." + side + ".ro" });
      }
    });
    chapter.brief?.forEach((screen, i) => {
      screen.lines?.forEach(({ ro }, j) => add(ro, { ...source, field: `brief.${i}.lines.${j}.ro` }));
      screen.table?.rows.forEach((row, j) => {
        add(tableRowSpeech(row), { ...source, field: `brief.${i}.table.rows.${j}` });
      });
    });
    collectExercises(add, chapter.exercises, source, retired);
    for (const variant of ["main", "transfer"]) {
      const key = chapter.id + "." + variant;
      const task = chapter.listening;
      const script = variant === "main" ? task.script : task.transferScript;
      const pace = variant === "main" ? task.pace : task.transferPace;
      const cues = catalog[key]?.cues;
      const client = studioCues(key, script, pace);
      if (JSON.stringify(cues) !== JSON.stringify(buildCues(key, script, pace)) || cues.length !== client.length) {
        throw new Error("Обнови listening-cues для " + key);
      }
      cues.forEach(({ text, pace, id, speaker }, i) => {
        if (!courseSpeech(text) || client[i].text !== text || client[i].pace !== pace) {
          throw new Error("Проверь реплику " + id);
        }
        add(text, { ...source, field: "listening." + variant + "." + i, cueId: id, speaker }, pace);
      });
    }
  }
}

function collectLife(add, level) {
  const file = "life-" + level;
  const life = read(file);
  const pairs = (items, id, field) => items.forEach((item, i) =>
    add(item.ro, { level, file, id, field: field + "." + i + ".ro" }));
  for (const unit of life.units) {
    const { id } = unit;
    pairs(unit.words, id, "words");
    pairs(unit.phrases, id, "phrases");
    pairs(unit.theory.examples, id, "theory.examples");
    unit.theory.mistakes.forEach((item, i) =>
      add(item.right, { level, file, id, field: "theory.mistakes." + i + ".right" }));
    add(unit.transfer.model, { level, file, id, field: "transfer.model" });
    for (const e of unit.exercises) {
      add(e.text, { level, file, id: e.id, field: "text" });
      add(speakablePrompt(e.prompt, e.type), { level, file, id: e.id, field: "prompt" });
    }
  }
  for (const topic of life.theory ?? []) {
    topic.sections.forEach((section, i) => pairs(section.examples, topic.lessonId, "sections." + i + ".examples"));
  }
  if (level !== "A1") {
    const missionFile = level + "-mission-support";
    for (const mission of read(missionFile).missions) {
      mission.phrases.forEach((item, i) =>
        add(item.ro, { level, file: missionFile, id: mission.missionId, field: "phrases." + i + ".ro" }));
    }
  }
}

function collectCards(add, selected) {
  for (const name of readdirSync(join(site, "content/lexicon")).sort()) {
    if (!name.endsWith(".json")) continue;
    const file = "lexicon/" + name.slice(0, -5);
    const data = read(file);
    for (const entry of Array.isArray(data) ? data : data.entries) {
      if (!selected.includes(entry.level)) continue;
      const source = { level: entry.level, file, id: entry.id };
      add(entry.lemma, { ...source, field: "lemma" });
      entry.cardForms?.forEach((form, i) => add(form, { ...source, field: "cardForms." + i }));
      add(entry.example?.ro, { ...source, field: "example.ro" });
      for (const [sense, value] of Object.entries(entry.cardSenses ?? {})) {
        add(value.example?.ro, { ...source, field: "cardSenses." + sense + ".example.ro" });
      }
    }
  }
}

export function collect(profile, selected) {
  const { add, clips } = inventory(profile);
  const catalog = read("deep/listening-cues");
  const retired = new Set(existsSync(join(site, "content/deep/retired.json")) ? read("deep/retired") : []);
  for (const level of selected) {
    collectChapters(add, level, catalog, retired);
    if (level !== "A0") collectLife(add, level);
  }
  for (const [id, mission] of Object.entries(read("phrase-missions"))) {
    const level = id.split(".")[1];
    if (selected.includes(level)) add(mission.ro, { level, file: "phrase-missions", id, field: "ro" });
  }
  romanianMap.forEach(({ chapterId: id, examples }, i) => {
    const level = id.split(".")[1];
    if (!selected.includes(level)) return;
    examples.forEach(({ ro }, j) => addExample(add, ro, {
      level, file: "lib/course/romanian-map.ts", id, field: `romanianMap.${i}.examples.${j}.ro`,
    }));
  });
  collectCards(add, selected);
  return [...clips.values()];
}

// Ogg/Opus: сверяем CRC каждой страницы, последовательность, заголовок и конечную гранулу.
function pageCrc(page) {
  let crc = 0;
  for (let i = 0; i < page.length; i++) {
    if (i < 22 || i >= 26) crc ^= page[i] << 24;
    for (let bit = 0; bit < 8; bit++) crc = (crc << 1) ^ (crc < 0 ? 0x04c11db7 : 0);
  }
  return crc >>> 0;
}

export function inspectOpus(bytes) {
  const invalid = () => { throw new Error("Повреждён файл Ogg/Opus"); };
  let cursor = 0, seq = 0, skip = 0, samples = 0;
  const serial = bytes.readUInt32LE(14);
  while (cursor < bytes.length) {
    const page = bytes.subarray(cursor);
    if (page.length < 28 || page.toString("ascii", 0, 4) !== "OggS" || page[4] !== 0 ||
        page.readUInt32LE(14) !== serial || page.readUInt32LE(18) !== seq++) invalid();
    const start = 27 + page[26];
    const end = start + page.subarray(27, start).reduce((sum, size) => sum + size, 0);
    if (end > page.length || pageCrc(page.subarray(0, end)) !== page.readUInt32LE(22)) invalid();
    if (cursor === 0) {
      if (!(page[5] & 2) || end < start + 19 || page.toString("ascii", start, start + 8) !== "OpusHead"
        || page[start + 8] !== 1 || page[start + 9] !== 1) invalid();
      skip = page.readUInt16LE(start + 10);
    } else if (seq === 2 && page.toString("ascii", start, start + 8) !== "OpusTags") invalid();
    cursor += end;
    if (Boolean(page[5] & 4) !== (cursor === bytes.length)) invalid();
    samples = Number(page.readBigUInt64LE(6)) - skip;
  }
  if (seq < 3 || !Number.isSafeInteger(samples) || samples < 48 || samples > 48000 * 3600) invalid();
  return { fileSha256: sha(bytes), bytes: bytes.length, durationMs: Math.round(samples / 48) };
}

export function verified(clip, root) {
  const file = join(root, "public", clipUrl(clip.key));
  const proof = join(root, "audio/receipts", clip.key + ".json");
  if (!existsSync(file) && !existsSync(proof)) return;
  if (!existsSync(file) || !existsSync(proof)) throw new Error("Нет файла или квитанции " + clip.key);
  const receipt = json(proof);
  const actual = inspectOpus(readFileSync(file));
  if (receipt.key !== clip.key || Object.entries(actual).some(([k, v]) => v !== receipt[k])) {
    throw new Error("Не совпадает контрольная сумма или размер " + clip.key);
  }
  return actual;
}

export function buildManifest(clips, profile, root = site) {
  const shards = new Map();
  const records = clips.map(clip => {
    if (clip.key !== sha(clipIdentity(clip.spokenText, profile, clip.pace)) ||
        clip.textHash !== sha(clip.spokenText)) throw new Error("Неверный ключ фразы");
    const info = verified(clip, root);
    if (!info) return clip;
    const ready = { key: clip.key, voice: profile.voice, ...info };
    if (!isReadyClip(ready) || profile.provider === "pending") throw new Error("Нет проверенного голоса");
    const prefix = clip.textHash.slice(0, 2);
    if (!shards.has(prefix)) shards.set(prefix, {});
    shards.get(prefix)[lookupKey(clip.textHash, clip.pace)] = ready;
    return { ...clip, status: "ready", ...info };
  });
  const paths = new Map();
  const pub = join(root, "public", audioRoot);
  const rows = records.map(record => JSON.stringify(record)).join(",\n");
  paths.set(join(root, "audio/manifest-v1.json"), '{"schema":1,"profile":' + JSON.stringify(profile) + ',"clips":[\n' + rows + '\n]}');
  for (const [prefix, shard] of shards) paths.set(join(pub, "index", prefix + ".json"), JSON.stringify(shard));
  paths.set(join(pub, "index.json"), JSON.stringify({ shards: [...shards.keys()].sort() }));
  return { paths, records };
}

export function outputManifest(paths, check) {
  for (const [file, content] of paths) {
    const expected = content + "\n";
    if (check) {
      if (!existsSync(file) || readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== expected) {
        throw new Error("Пересобери манифест: " + file);
      }
    } else {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, expected);
    }
  }
}

export function checkBuild({ paths, records }, root = site) {
  const client = join(root, "dist/client");
  const indexes = new Map();
  for (const [file, contents] of paths) {
    if (dirname(file) === join(root, "audio")) continue;
    indexes.set(join(client, relative(join(root, "public"), file)), contents);
  }
  outputManifest(indexes, true);
  let bytes = 0;
  for (const clip of records) {
    if (clip.status !== "ready") continue;
    const data = readFileSync(join(client, clipUrl(clip.key)));
    if (data.length !== clip.bytes || sha(data) !== clip.fileSha256) throw new Error("Повреждён клип в сборке " + clip.key);
    bytes += data.length;
  }
  const files = readdirSync(client, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());
  return { files: files.length, bytes };
}

export function report(clips) {
  const chars = clips.reduce((n, c) => n + [...c.spokenText].length, 0);
  const seconds = clips.reduce((n, c) => n + [...c.spokenText].length / 12 + 0.4, 0);
  const mb = [24, 32].map(k => (seconds * k / 8000).toFixed(1)).join("–");
  const ready = clips.filter(c => c.status === "ready");
  const bytes = ready.reduce((n, c) => n + c.bytes, 0);
  return { chars, summary: "Готово " + ready.length + "/" + clips.length + ", " + bytes +
    " байт. Пропущено " + (clips.length - ready.length) + ". " + chars + " знаков, оценка " + mb + " МБ." };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({ options: {
      levels: { type: "string" }, provider: { type: "string" }, voice: { type: "string" },
      check: { type: "boolean" }, "dry-run": { type: "boolean" }, "check-dist": { type: "boolean" },
    } }));
  } catch {
    console.error("Проверь параметры. Секреты допустимы только в окружении");
    process.exitCode = 1;
    return;
  }
  const profile = voiceProfile(values.provider, values.voice);
  const clips = collect(profile, selectedLevels(values.levels));
  const { paths, records } = buildManifest(clips, profile);
  const check = values.check || values["check-dist"];
  if (!values["dry-run"] || check) outputManifest(paths, check);
  if (values["check-dist"]) console.log("Файлы клиента и байты клипов", checkBuild({ paths, records }));
  console.log(report(records).summary);
  console.log("Байт в манифесте и открытых индексах:", [...paths.values()].map(s => Buffer.byteLength(s) + 1));
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) main();
