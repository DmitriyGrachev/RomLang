import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const levels = ["A0", "A1", "A2", "B1", "B2"];
const directory = new URL("../content/deep/", import.meta.url);
const output = new URL("listening-cues.json", directory);

// Only these unlabelled paragraph breaks are actual changes of speaker.
const paragraphSpeakers = new Map([
  ["G.B2.34.main", ["Reporter", "Ana"]],
  ["G.B2.34.transfer", ["Ioana", "Andrei", "Ioana"]],
  ["G.B2.35.transfer", ["Victor", "Mara", "Victor", "Mara", "Victor"]],
  ["G.B2.37.transfer", ["Paul", "Ana", "Paul", "Ana", "Paul", "Ana"]],
]);

function turns(key, script) {
  if (typeof script !== "string" || !script.trim()) throw new Error(`Пустой сценарий ${key}`);
  let lines = script.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (key.startsWith("G.A0.01.") && lines.length === 1) {
    lines = lines[0].split(/(?<=[.!?])\s+(?=(?:Ana|Dan|Paul|Irina):\s)/);
  }

  const labelled = lines.map(line => /^(\p{Lu}[\p{L}-]*):\s*(.*)$/u.exec(line));
  if (lines.length > 1 && labelled.some(Boolean)) {
    const names = new Set(labelled.map(match => match?.[1]));
    if (names.size < 2 || names.size > 3) throw new Error(`Проверьте участников ${key}`);
    return labelled.map((match, index) => {
      if (!match?.[2]) throw new Error(`Проверьте реплику ${key} №${index + 1}`);
      return { speaker: match[1], text: match[2] };
    });
  }

  const speakers = paragraphSpeakers.get(key);
  if (speakers) {
    if (speakers.length !== lines.length) throw new Error(`Проверьте роли ${key}`);
    return lines.map((text, index) => ({ speaker: speakers[index], text }));
  }
  return [{ speaker: "Narrator", text: script.trim() }];
}

export function buildCues(key, script, pace = "normal") {
  if (!["slow", "normal", "brisk"].includes(pace)) throw new Error(`Неверный темп ${key}`);
  const phrases = turns(key, script);
  const copies = Map.groupBy(phrases, line => JSON.stringify(line));
  const counts = new Map();
  return phrases.map(line => {
    const {speaker, text} = line;
    const hash = createHash("sha256").update(JSON.stringify([speaker, text])).digest("hex").slice(0, 20);
    const occurrence = (counts.get(hash) ?? 0) + 1;
    counts.set(hash, occurrence);
    // Never assign a removed duplicate's audio to the remaining occurrence.
    const count = copies.get(JSON.stringify(line)).length;
    return { id: `${key}.${hash}.${count}.${occurrence}`, speaker, pace, text };
  });
}

export function buildCatalog() {
  const catalog = Object.create(null);
  for (const level of levels) {
    const chapters = JSON.parse(readFileSync(new URL(`${level}.json`, directory), "utf8"));
    for (const { id, listening } of chapters) {
      if (!id.startsWith(`G.${level}.`) || catalog[`${id}.main`]) throw new Error(`Проверьте ID ${id}`);
      for (const variant of ["main", "transfer"]) {
        const key = `${id}.${variant}`;
        const main = variant === "main";
        const script = main ? listening.script : listening.transferScript;
        const pace = main ? listening.pace : listening.transferPace;
        const cues = buildCues(key, script, pace);
        if (pace && script.includes("\n") && cues.length < 2) throw new Error(`Пропущены подписи ${key}`);
        catalog[key] = { speakers: [...new Set(cues.map(cue => cue.speaker))], cues };
      }
    }
  }
  if (Object.keys(catalog).length !== 288) throw new Error("Ожидалось 288 сценариев");
  return catalog;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const catalog = buildCatalog();
  const serialized = JSON.stringify(catalog, null, 2) + "\n";
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--write") {
    writeFileSync(output, serialized);
  } else if (args.length) {
    throw new Error("node scripts/build-listening-cues.mjs [--write]");
  } else if (!existsSync(output) || readFileSync(output, "utf8").replaceAll("\r\n", "\n") !== serialized) {
    throw new Error("Обновите разметку командой node scripts/build-listening-cues.mjs --write");
  }
  console.log(`Сценариев: ${Object.keys(catalog).length}. Реплик: ${Object.values(catalog).flatMap(s => s.cues).length}.`);
}
