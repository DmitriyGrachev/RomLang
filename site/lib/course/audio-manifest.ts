import { dialogueVoice } from "./talk-resources.ts";

export const audioRoot = "/audio/v1";
export const audioMime = "audio/ogg";
export type Pace = "normal" | "slow" | "brisk";
/** `role` picks one of two voices, so the learner hears who is speaking. */
export type CourseCue = { text: string; pace?: Pace; role?: number };

// Сборщик сверяет проекцию со всеми listening-cues. В клиент не попадает каталог сценариев.
// Два собеседника говорят по очереди. Число — голос первого: 0 — женский, 1 — мужской.
const paragraphDialogs = new Map([["G.B2.34.main", 1], ["G.B2.34.transfer", 0], ["G.B2.35.transfer", 1], ["G.B2.37.transfer", 1]]);

/** One voice per speaker. Two men or two women still get different voices. */
function speakerRoles(names: string[]) {
  const speakers = [...new Set(names)];
  const roles = speakers.map(name => dialogueVoice(name, ""));
  const distinct = new Set(roles).size > 1;
  return names.map(name => {
    const i = speakers.indexOf(name);
    return distinct ? roles[i] : (roles[0] + i) % 2;
  });
}

export function studioCues(key: string, script: string, pace: Pace = "normal"): CourseCue[] {
  const label = /^(\p{Lu}[\p{L}-]*):\s*/u;
  const spoken = (lines: string[]) => {
    const roles = speakerRoles(lines.map(line => label.exec(line)?.[1] ?? ""));
    return lines.map((line, i) => ({ text: line.replace(label, ""), pace, ...(new Set(roles).size > 1 && { role: roles[i] }) }));
  };
  const lines = script.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (key.startsWith("G.A0.01.") && lines.length === 1) {
    return spoken(lines[0].split(/(?<=[.!?])\s+(?=(?:Ana|Dan|Paul|Irina):\s)/));
  }
  if (lines.length > 1 && lines.every(line => label.test(line))) return spoken(lines);
  const first = paragraphDialogs.get(key);
  if (first === undefined) return [{ text: script.trim(), pace }];
  return lines.map((text, i) => ({ text, pace, role: (first + i) % 2 }));
}

export type VoiceProfile = {
  provider: string;
  modelVersion: string;
  voice: string;
  styleVersion: string;
  synthesisRate: number;
  format: string;
  encoderVersion: string;
};

export type ReadyClip = {
  key: string;
  voice: string;
  bytes: number;
  fileSha256: string;
  durationMs: number;
};

export function normalizeSpeech(text: string) {
  return text.normalize("NFC").replace(/\s+/gu, " ").trim();
}

// Ошибки и разметка ударения в старых упражнениях не служат образцом речи.
const silent = new Set([
  "Mariaesteaici", "tara", "mar", "doi pom", "Ea este douăzeci de ani.",
  "Radu alege un cadou pentru Radu.", "Actorul îi spune lui că e gata.",
  "CA", "FEA", "MA", "REȘTI", "BU", "MESC", "NI", "ICI", "fea",
]);

export function courseSpeech(text: string) {
  const value = normalizeSpeech(text);
  if (!/[a-zăâîșț]/iu.test(value) || silent.has(value)) return;
  if (/[^a-zăâîșț0-9 .,!?;:„“”"'’«»%–—‑‐…-]/iu.test(value)) return;
  if (/\.{3}|…(?![”»])|[,:;]$|(?:^| )\d+\.\s/u.test(value)) return;
  if (/(?:^|[ -])[A-ZĂÂÎȘȚ]{2,}-|-[A-ZĂÂÎȘȚ]{2,}|^A-ce-le$/u.test(value)) return;
  return value;
}

// Только проверенные пометы из примеров и сравнений G.A0.07.
// У омографов acele и modele снятие пометы уничтожило бы различие в ударении.
const stressExamples = new Map([
  ["CA-să", "casă"],
  ["ca-FEA", "cafea"],
  ["MA-să", "masă"],
  ["bu-cu-REȘTI", "București"],
  ["BU-nă", "bună"],
  ["mul-țu-MESC", "mulțumesc"],
  ["Ro-mâ-NI-a", "România"],
  ["a-ICI", "aici"],
  ["o-RAȘ", "oraș"],
  ["fru-MOS", "frumos"],
  ["CAR-te", "carte"],
  ["far-ma-CI-e", "farmacie"],
  ["fa-MI-li-e", "familie"],
  ["a cân-TA", "a cânta"],
  ["a MER-ge", "a merge"],
  ["lu-CREZ", "lucrez"],
  ["LU-cru", "lucru"],
]);

export function lessonExampleSpeech(text: string) {
  return courseSpeech(stressExamples.get(text) ?? text);
}

export function paceRate(pace: Pace = "normal") {
  return { slow: 0.8, normal: 1, brisk: 1.1 }[pace];
}

// Фиксированный порядок полей одинаков при пересборке и при генерации.
export function clipIdentity(text: string, profile: VoiceProfile, pace: Pace = "normal") {
  return JSON.stringify([
    1, "ro-RO", normalizeSpeech(text), profile.provider, profile.modelVersion,
    profile.voice, profile.styleVersion, pace, profile.synthesisRate,
    profile.format, profile.encoderVersion,
  ]);
}

export function isDigest(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export function clipUrl(key: string) {
  if (!isDigest(key)) throw new Error("Неверный ключ аудио");
  return audioRoot + "/" + key.slice(0, 2) + "/" + key + ".ogg";
}

export function lookupKey(textHash: string, pace: Pace = "normal") {
  return textHash + "." + pace;
}

export function isReadyClip(clip: Partial<ReadyClip> | undefined): clip is ReadyClip {
  return !!clip && isDigest(clip.key) && isDigest(clip.fileSha256)
    && typeof clip.voice === "string" && !!clip.voice.trim()
    && Number.isSafeInteger(clip.bytes) && clip.bytes! > 0 && clip.bytes! <= 25 * 1024 ** 2
    && Number.isSafeInteger(clip.durationMs) && clip.durationMs! > 0;
}
