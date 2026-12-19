import { randomInt, randomUUID } from "node:crypto";
import {
  appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { clipUrl, paceRate } from "../lib/course/audio-manifest.ts";
import {
  collect, inspectOpus, inventory, pilotProfiles, report, selectedLevels, site, verified, voiceProfile,
} from "./build-audio-manifest.mjs";

export const pilot = [
  "Bună ziua!", "Mulțumesc!", "Cu plăcere!", "Scuzați!", "Nu înțeleg.",
  "Vorbiți mai rar, vă rog.", "Puteți să repetați?", "Învăț română.", "Doriți o pungă?", "Plătesc cu cardul.",
  "Atât, mulțumesc.", "Doi lei cincizeci.", "Alo, bună ziua! Sunt curierul.", "Apartamentul 25, scara B, etajul 4.",
  "Îmi pare bine!", "La ce stație cobor?", "O apă plată.", "E trei și jumătate.",
  "Ne vedem mâine la zece.", "Nu avem apă caldă.",
];

export function pilotClips(profile) {
  const { add, clips } = inventory(profile);
  pilot.forEach((text, i) => add(text, { id: "R4." + (i + 1), field: "pilot" }));
  return [...clips.values()];
}

// Таблица для слушателя и закрытое соответствие именам голосов хранятся отдельно.
export function blindTrial(profiles) {
  const variants = profiles.map(pilotClips);
  const answers = {};
  const scores = pilot.flatMap((text, i) => {
    const order = variants.map(clips => clips[i].key);
    for (let j = order.length - 1; j > 0; j--) {
      const k = randomInt(j + 1);
      [order[j], order[k]] = [order[k], order[j]];
    }
    return order.map((key, j) => {
      const id = (i + 1) + "-" + String.fromCharCode(65 + j);
      answers[id] = key;
      return { id, text, замены: "", диакритика: "", ударение: "", числа: "", конечное_i: "",
        ясность: "", естественность: "", медленно: "" };
    });
  });
  return { answers, scores };
}

export function saveTrial(work, root, profile) {
  const available = pilotProfiles.filter(p => pilotClips(p).every(clip => verified(clip, root)));
  if (!available.some(p => p.voice === profile.voice)) throw new Error("Нет полного пилота для выбранного голоса");
  const dir = join(work, "trial");
  const scoreFile = join(dir, "scores.json");
  const answerFile = join(work, "answers.json");
  const costFile = join(work, "actual-cost.json");
  const { answers, scores } = blindTrial(available);
  if (existsSync(scoreFile)) {
    const previous = JSON.parse(readFileSync(answerFile, "utf8"));
    const rows = JSON.parse(readFileSync(scoreFile, "utf8"));
    const byKey = new Map(rows.map(row => [previous[row.id], row]));
    const keys = new Set(Object.values(answers));
    if (byKey.size !== rows.length || rows.length !== Object.keys(previous).length ||
        [...byKey.keys()].some(key => !keys.has(key))) {
      throw new Error("Проверь прежнюю таблицу пилота и наличие всех записей");
    }
    if (byKey.size === keys.size) return;
    // После перемешивания буква варианта может измениться. Оценки следуют за файлом.
    for (const row of scores) {
      const saved = byKey.get(answers[row.id]);
      if (saved) Object.assign(row, saved, { id: row.id, text: row.text });
    }
    atomic(join(work, "trial-previous.json"), JSON.stringify({ answers: previous, scores: rows }));
  }
  for (const [id, key] of Object.entries(answers)) {
    atomic(join(dir, id + ".ogg"), readFileSync(join(root, "public", clipUrl(key))));
  }
  atomic(answerFile, JSON.stringify(answers));
  if (!existsSync(costFile)) atomic(costFile, JSON.stringify({ provider: profile.provider, usd: null }));
  atomic(scoreFile, JSON.stringify(scores, null, 2));
}

function atomic(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const temp = file + "." + randomUUID() + ".tmp";
  writeFileSync(temp, data, { flag: "wx" });
  renameSync(temp, file);
}

function storeClip(root, clip, bytes) {
  const info = inspectOpus(bytes);
  if (bytes.length > 25 * 1024 ** 2) throw new Error("Превышен размер файла");
  const path = join(root, "public", clipUrl(clip.key));
  atomic(path, bytes);
  atomic(join(root, "audio/receipts", clip.key + ".json"), JSON.stringify({ key: clip.key, ...info }));
  verified(clip, root);
}

function plan(clips, root) {
  const records = clips.map(clip => {
    const info = verified(clip, root);
    return info ? { ...clip, ...info, status: "ready" } : clip;
  });
  const missing = records.filter(c => c.status !== "ready");
  return { missing, ...report(records) };
}

function money(value) {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(String(value))) throw new Error("Стоимость не подтверждена");
  const micros = Math.round(Number(value) * 1e6);
  if (!Number.isSafeInteger(micros)) throw new Error("Неверная стоимость");
  return micros;
}

export function budget(clips, price, spent, maximum) {
  const rate = money(price);
  const limit = money(maximum);
  if (rate === 0 || !limit || limit > 20e6) throw new Error("Проверь тариф и лимит до 20 USD");
  const charges = clips.map(c => Math.ceil([...c.spokenText].length * rate / 1e6));
  const total = charges.reduce((sum, n) => sum + n, money(spent));
  if (total > limit) throw new Error("Превышен суммарный бюджет D2");
  return charges;
}

function readJournal(file) {
  if (!existsSync(file)) return 0;
  let spent = 0;
  let pending;
  for (const line of readFileSync(file, "utf8").trim().split("\n")) {
    const { key, micros, state } = JSON.parse(line);
    if (!pending && state === "start" && Number.isSafeInteger(micros) && micros > 0) {
      pending = key;
      spent += micros;
    } else if (pending && key === pending && state === "done") pending = undefined;
    else throw new Error("Проверь журнал D2");
  }
  if (pending) throw new Error("Неизвестно списание. Сверь журнал D2 до повторного запуска");
  return spent;
}

// Вызовы последовательные. Даже при потере связи или сбое записи резерв остаётся в журнале.
export async function executeBatch({ root, work, clips, price, spent, maximum, synthesize, pilotRoot = root }) {
  mkdirSync(work, { recursive: true });
  const lock = join(work, "budget.lock");
  const journal = join(work, "budget.jsonl");
  const handle = openSync(lock, "wx");
  try {
    const { missing } = plan(clips, root);
    const previous = readJournal(journal) + money(spent);
    const reuse = missing.filter(clip => pilotRoot !== root && verified(clip, pilotRoot));
    const approved = new Set(reuse.map(clip => clip.key));
    const pending = missing.filter(clip => !approved.has(clip.key));
    const charges = budget(pending, price, previous / 1e6, maximum);
    for (const clip of reuse) {
      storeClip(root, clip, readFileSync(join(pilotRoot, "public", clipUrl(clip.key))));
    }
    for (const [i, clip] of pending.entries()) {
      const { key } = clip;
      appendFileSync(journal, JSON.stringify({ key, state: "start", micros: charges[i] }) + "\n");
      const bytes = await synthesize(clip);
      storeClip(root, clip, bytes);
      appendFileSync(journal, JSON.stringify({ key, state: "done" }) + "\n");
    }
    return missing.length;
  } finally {
    closeSync(handle);
    unlinkSync(lock);
  }
}

function providerAdapter(profile, env) {
  if (profile.provider !== "google") throw new Error("Нет подтверждённого тарифа D2 и доступного сервиса");
  if (env.ROMLANG_AUDIO_D2 !== "google" || !env.GOOGLE_ACCESS_TOKEN || !env.GOOGLE_CLOUD_PROJECT) {
    throw new Error("Нет подтверждения D2 или доступа Google в окружении");
  }
  return async clip => {
    if (Buffer.byteLength(clip.spokenText) > 5000) throw new Error("Фраза длиннее лимита сервиса");
    const body = JSON.stringify({
      input: { text: clip.spokenText },
      voice: { languageCode: "ro-RO", name: profile.voice },
      audioConfig: { audioEncoding: "OGG_OPUS", speakingRate: paceRate(clip.pace) * profile.synthesisRate },
    });
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(30000), body,
        headers: {
          "Content-Type": "application/json", Authorization: "Bearer " + env.GOOGLE_ACCESS_TOKEN,
          "x-goog-user-project": env.GOOGLE_CLOUD_PROJECT,
        },
      });
      // Повторяем только явный отказ по квоте. При 5xx списание неизвестно.
      if (result.status === 429 && attempt < 2) {
        const after = result.headers.get("retry-after");
        const delay = after && !/^\d+$/.test(after) ? Date.parse(after) - Date.now() : Number(after) * 1000;
        if (!Number.isFinite(delay) || delay > 60000) break;
        await new Promise(resolve => setTimeout(resolve, Math.max(delay, 1000 * 2 ** attempt)));
        continue;
      }
      if (!result.ok) break;
      return Buffer.from((await result.json()).audioContent, "base64");
    }
    throw new Error("Сервис не подтвердил синтез. Сверь расход D2");
  };
}

/** @param {string[]} args @param {Record<string, string | undefined>} env */
export async function generate(args, env = process.env) {
  let values;
  try {
    ({ values } = parseArgs({ args, options: {
      provider: { type: "string" }, voice: { type: "string" }, model: { type: "string" },
      sample: { type: "string" }, levels: { type: "string" }, "max-usd": { type: "string" },
      execute: { type: "boolean" }, resume: { type: "boolean" }, "dry-run": { type: "boolean" },
    } }));
  } catch {
    throw new Error("Проверь параметры. Секреты допустимы только в окружении");
  }
  if (values.execute && values["dry-run"]) throw new Error("Выбери один режим");
  if (values.sample !== undefined && (values.sample !== "20" || values.levels)) throw new Error("Для пилота укажи --sample 20");
  const profile = voiceProfile(values.provider, values.voice, values.model);
  const work = join(site, "work/audio-d2");
  const root = values.sample ? join(work, "pilot") : site;
  const clips = values.sample ? pilotClips(profile) : collect(profile, selectedLevels(values.levels));
  const { missing, summary } = plan(clips, root);
  const chars = report(missing).chars;
  if (!values.execute) {
    const estimate = profile.provider === "google" ? "Ориентир R4 по 4 USD/млн: " + (chars * 4 / 1e6).toFixed(6) + " USD."
      : "Нет подтверждённого тарифа D2. Генерация запрещена.";
    return "Dry-run. " + summary + " " + estimate;
  }
  if (!values.sample && (!values.resume || !values.levels || env.ROMLANG_AUDIO_APPROVED_VOICE !== profile.voice)) {
    throw new Error("Для партии нужны выбор голоса после пилота, --levels и --resume");
  }
  const synthesize = providerAdapter(profile, env);
  const count = await executeBatch({
    root, work, clips, synthesize, pilotRoot: join(work, "pilot"), price: env.ROMLANG_AUDIO_USD_PER_MILLION,
    spent: env.ROMLANG_AUDIO_PRIOR_USD, maximum: values["max-usd"],
  });
  if (values.sample) saveTrial(work, root, profile);
  return "Добавлено записей: " + count;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  try {
    console.log(await generate(process.argv.slice(2)));
  } catch (error) {
    console.error(/^[А-ЯЁ]/u.test(error.message) ? error.message : "Ошибка аудио. Проверь файлы и журнал D2");
    process.exitCode = 1;
  }
}
