"use client";

import { useEffect, useRef, useState } from "react";
import { isRomanian, playCourseAudio } from "../../lib/course/audio-playback.ts";
import { Button } from "./Button.tsx";

export type SayButtonProps = {
  text: string;
  label?: string;
  rate?: number;
  playing?: boolean;
  shortcut?: boolean;
  onRequest?: () => void;
  onFallback?: (message: string) => void;
  onPlay?: () => boolean | void;
  onComplete?: () => void;
};

export type SpeechPlan = "speak" | "speak-and-wait" | "missing-voice";

export function speechPlan(voices: readonly { lang: string }[], voicesChanged: boolean): SpeechPlan {
  if (voices.some(isRomanian)) return "speak";
  return voicesChanged || voices.length > 0 ? "missing-voice" : "speak-and-wait";
}

export function SayButton({ text, label = "Послушать", rate = 1, playing, shortcut, onRequest, onFallback, onPlay, onComplete }: SayButtonProps) {
  const [message, setMessage] = useState("");
  const [active, setActive] = useState(false);
  const stop = useRef<() => void>(undefined);

  useEffect(() => {
    return () => {
      stop.current?.();
      setMessage("");
    };
  }, [text, rate]);

  function speak() {
    setMessage("");
    stop.current?.();
    setActive(true);
    stop.current = playCourseAudio({
      onStop: () => setActive(false),
      cues: [{ text }],
      rate,
      onFallback: onFallback ?? setMessage,
      onPlay,
      onComplete,
    });
  }

  const lit = playing ?? active;
  const size = shortcut ? 56 : playing !== undefined ? 40 : undefined;
  const icon = shortcut ? 19 : size ? 14 : 12;
  return (
    <span className="rl-ds-speech">
      <Button variant="icon" className="rl-ds-say"
        aria-label={playing ? "Остановить" : label}
        aria-keyshortcuts={shortcut ? "Control+Space" : undefined}
        onClick={onRequest ?? speak}
        style={{
          width: size, height: size, flexBasis: size,
          ...(lit && {
            background: "var(--rl-ds-blue)", color: "var(--rl-ds-blue-ink)",
            boxShadow: "0 0 0 6px var(--rl-ds-blue-soft)",
          }),
        }}>
        <svg style={{width: icon, height: icon}} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          {playing ? <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />
            : <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" fill="currentColor" />}
        </svg>
      </Button>
      {!onFallback && <span role="status">{message}</span>}
    </span>
  );
}
