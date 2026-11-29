"use client";

import { useState } from "react";
import { Volume2 } from "lucide-react";
import { Button } from "./Button.tsx";

export type SayButtonProps = {
  text: string;
  label?: string;
  rate?: number;
  onFallback?: (message: string) => void;
};

export function SayButton({ text, label = "Послушать", rate = 0.9, onFallback }: SayButtonProps) {
  const [message, setMessage] = useState("");

  function fallback(reason: string) {
    if (onFallback) onFallback(reason);
    else setMessage(reason);
  }

  function speak() {
    const unavailable = "Озвучка недоступна в этом браузере.";
    setMessage("");
    try {
      const synth = window.speechSynthesis;
      const voice = synth.getVoices().find(({ lang }) => /^ro(?:[-_]|$)/i.test(lang));
      if (!voice) {
        fallback("В браузере нет румынского голоса.");
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ro-RO";
      utterance.voice = voice;
      utterance.rate = rate;
      utterance.onerror = ({ error }) => {
        if (error !== "canceled" && error !== "interrupted") fallback(unavailable);
      };
      synth.cancel();
      synth.speak(utterance);
    } catch {
      fallback(unavailable);
    }
  }

  return (
    <span className="rl-ds-speech">
      <Button variant="icon" className="rl-ds-say" aria-label={label} onClick={speak}>
        <Volume2 size={17} aria-hidden="true" />
      </Button>
      {!onFallback && <span role="status">{message}</span>}
    </span>
  );
}
