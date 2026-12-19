"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, RotateCcw, X } from "lucide-react";
import type { Navigate } from "../components/CourseApp";
import type { Learning } from "../components/useLearning";
import { Button } from "../ds/Button.tsx";
import { ProgressSegments } from "../ds/ProgressSegments.tsx";
import { SayButton } from "../ds/SayButton.tsx";
import { WordBank } from "../ds/WordBank.tsx";
import "./extra-practice.css";

type Phrase = {
  ro: string;
  ru: string;
  roId: number;
  roAuthor: string;
  roUrl: string;
  license: string;
  licenseUrl: string;
  translationSource: "RomLang";
};

type Props = { learning: Learning; navigate: Navigate; id?: string };
type Catalog = Record<string, Phrase[]>;

function webLink(value: unknown) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function usable(row: unknown): row is Phrase {
  if (!row || typeof row !== "object") return false;
  const p = row as Partial<Phrase>;
  return [p.ro, p.ru, p.roAuthor, p.license].every(s => typeof s === "string" && s.trim()) &&
    typeof p.roId === "number" && Number.isSafeInteger(p.roId) && p.roId > 0 &&
    webLink(p.roUrl) && webLink(p.licenseUrl) && p.translationSource === "RomLang";
}

function readCatalog(data: unknown) {
  const chapters: Catalog = {};
  if (data && typeof data === "object") {
    for (const [id, rows] of Object.entries(data)) {
      if (!/^G\.A[12]\.\d{2}$/.test(id) || !Array.isArray(rows)) continue;
      const phrases = rows.filter(usable);
      if (phrases.length) chapters[id] = phrases;
    }
  }
  return chapters;
}

export function ExtraPractice({ navigate, id }: Props) {
  const [catalog, setCatalog] = useState<Catalog | null>();
  useEffect(() => {
    let active = true;
    import("../../content/extra-practice.json")
      .then(module => { if (active) setCatalog(readCatalog(module.default)); })
      .catch(() => { if (active) setCatalog(null); });
    return () => { active = false; };
  }, []);

  const chapterId = id || Object.keys(catalog ?? {})[0];
  const lesson = chapterId && /^G\.(?:A[012]|B[12])\.\d{2}$/.test(chapterId) ? chapterId : undefined;
  const phrases = lesson && catalog?.[lesson];
  const leave = () => lesson ? navigate("learn", lesson) : navigate("course");

  return (
    <section className="rl-extra" aria-label="Ещё практика по этой теме">
      {phrases ? (
        <Practice key={lesson} phrases={phrases} leave={leave} />
      ) : (
        <>
          <p role="status">
            {catalog === undefined ? "Загружаем фразы…" :
              catalog === null ? "Не удалось загрузить фразы." : "Для этого урока пока нет дополнительных фраз."}
          </p>
          <Button variant="primary" onClick={leave}>{lesson ? "К уроку" : "К урокам"}</Button>
        </>
      )}
    </section>
  );
}

function shuffled(text: string) {
  const words = text.trim().split(/\s+/);
  for (let i = words.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [words[i], words[j]] = [words[j], words[i]];
  }
  if (words.join(" ") === text.trim().replace(/\s+/g, " ")) words.push(words.shift()!);
  return words;
}

function Practice({ phrases, leave }: { phrases: Phrase[]; leave: () => void }) {
  const [index, setIndex] = useState(0);
  const [tokens, setTokens] = useState(() => shuffled(phrases[0].ro));
  const [picked, setPicked] = useState<number[]>([]);
  const [shown, setShown] = useState(false);
  const prompt = useRef<HTMLHeadingElement>(null);
  const phrase = phrases[index];
  const last = index === phrases.length - 1;

  function start(next: number) {
    setIndex(next);
    setTokens(shuffled(phrases[next].ro));
    setPicked([]);
    setShown(false);
    prompt.current?.focus();
  }

  return (
    <>
      <div className="rl-extra-top">
        <button type="button" aria-label="К уроку" onClick={leave}><X /></button>
        {index > 0 && (
          <button type="button" aria-label="Предыдущая фраза" onClick={() => start(index - 1)}>
            <ArrowLeft />
          </button>
        )}
        <ProgressSegments label="Фразы" steps={phrases.map((_, i) =>
          i < index ? "done" : i === index ? "current" : "pending"
        )} />
        <span>{index + 1} из {phrases.length}</span>
      </div>
      <div className="rl-extra-ask">
        <SayButton key={index} text={phrase.ro} label="Послушать по-румынски" />
        <h1 tabIndex={-1} ref={prompt} aria-live="polite">{phrase.ru}</h1>
      </div>
      <p className="rl-extra-todo">Собери фразу по-румынски</p>
      <WordBank tokens={tokens} selectedIndices={picked} onChange={setPicked} checked={shown} />
      <div className="rl-extra-help">
        <button type="button" onClick={() => start(index)}>
          <RotateCcw size={18} /> Ещё раз
        </button>
      </div>
      <div className="rl-extra-feedback">
        <div aria-live="polite">
          {shown ? (
            <>
              <strong>Повтори вслух</strong>
              <span lang="ro">{phrase.ro}</span>
            </>
          ) : "Сравни с образцом. Это для себя, без оценки."}
        </div>
        <Button variant="primary" onClick={() => {
          if (!shown) setShown(true);
          else if (last) leave();
          else start(index + 1);
        }}>
          {shown ? (last ? "К уроку" : "Дальше") : "Показать пример"}
        </Button>
      </div>
      <details className="rl-extra-sources">
        <summary>Источники фраз</summary>
        <p>Румынские фразы взяты с Tatoeba. Перевод на русский — команда RomLang.</p>
        <ol>
          {phrases.map((p, i) => (
            <li key={i} aria-current={i === index ? "step" : undefined}>
              <a href={p.roUrl} target="_blank" rel="noopener noreferrer">Tatoeba №{p.roId}</a>
              {" · "}<bdi>{p.roAuthor}</bdi>{" · "}
              <a href={p.licenseUrl} target="_blank" rel="noopener noreferrer">{p.license}</a>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}
