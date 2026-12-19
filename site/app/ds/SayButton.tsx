"use client";

import { useEffect, useRef, useState } from "react";
import { isRomanian, playCourseAudio } from "../../lib/course/audio-playback.ts";
import { Button } from "./Button.tsx";

export type SayButtonProps = {
  text: string;
  label?: string;
  rate?: number;
  onFallback?: (message: string) => void;
  onPlay?: () => boolean | void;
  onComplete?: () => void;
};

export type SpeechPlan = "speak" | "speak-and-wait" | "missing-voice";

export function speechPlan(voices: readonly { lang: string }[], voicesChanged: boolean): SpeechPlan {
  if (voices.some(isRomanian)) return "speak";
  return voicesChanged || voices.length > 0 ? "missing-voice" : "speak-and-wait";
}

export function SayButton({ text, label = "Послушать", rate = 1, onFallback, onPlay, onComplete }: SayButtonProps) {
  const [message, setMessage] = useState("");
  const stop = useRef<() => void>(undefined);

  useEffect(() => {
    return () => {
      stop.current?.();
      setMessage("");
    };
  }, [text, rate]);

  function speak() {
    setMessage("");
    stop.current = playCourseAudio({
      cues: [{ text }],
      rate,
      onSource: setMessage,
      onFallback: onFallback ?? setMessage,
      onPlay,
      onComplete,
    });
  }

  return (
    <span className="rl-ds-speech">
      <Button variant="icon" className="rl-ds-say" aria-label={label} onClick={speak}>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>
      </Button>
      {(!onFallback || message) && <span role="status">{message}</span>}
    </span>
  );
}
