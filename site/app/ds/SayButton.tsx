"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "./Button.tsx";

export type SayButtonProps = {
  text: string;
  label?: string;
  rate?: number;
  onFallback?: (message: string) => void;
};

const missingVoice = "В браузере нет румынского голоса.";

function romanianVoice(synth: SpeechSynthesis) {
  return synth.getVoices().find(({ lang }) => /^ro(?:[-_]|$)/i.test(lang));
}

export type SpeechPlan = "speak" | "speak-and-wait" | "missing-voice";

/**
 * Decide what a click does. The voice list counts as loaded once `voiceschanged` fired or the
 * browser already returns voices (they may have loaded before this button mounted).
 */
export function speechPlan(voices: readonly { lang: string }[], voicesChanged: boolean): SpeechPlan {
  if (voices.some(({ lang }) => /^ro(?:[-_]|$)/i.test(lang))) return "speak";
  return voicesChanged || voices.length > 0 ? "missing-voice" : "speak-and-wait";
}

export function SayButton({ text, label = "Послушать", rate = 0.9, onFallback }: SayButtonProps) {
  const [message, setMessage] = useState("");
  const voicesChanged = useRef(false);
  const awaitingVoices = useRef(false);

  function fallback(reason: string) {
    if (onFallback) onFallback(reason);
    else setMessage(reason);
  }

  const handleVoicesChanged = useEffectEvent(() => {
    voicesChanged.current = true;
    if (!awaitingVoices.current) return;
    awaitingVoices.current = false;
    if (!romanianVoice(window.speechSynthesis)) fallback(missingVoice);
  });

  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const onVoicesChanged = () => handleVoicesChanged();
    synth.addEventListener("voiceschanged", onVoicesChanged);
    return () => synth.removeEventListener("voiceschanged", onVoicesChanged);
  }, []);

  function speak() {
    const unavailable = "Озвучка недоступна в этом браузере.";
    setMessage("");
    try {
      const synth = window.speechSynthesis;
      const voice = romanianVoice(synth);
      const plan = speechPlan(synth.getVoices(), voicesChanged.current);
      awaitingVoices.current = plan === "speak-and-wait";
      if (plan === "missing-voice") {
        fallback(missingVoice);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ro-RO";
      if (voice) utterance.voice = voice;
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
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>
      </Button>
      {!onFallback && <span role="status">{message}</span>}
    </span>
  );
}
