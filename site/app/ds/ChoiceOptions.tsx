"use client";

import { useEffect, useRef } from "react";
import { choiceShortcut } from "../../lib/course/ds-keyboard.ts";
import { Button } from "./Button.tsx";
import { RomanianText } from "./RomanianText.tsx";

export type ChoiceOptionsProps = {
  options: readonly string[];
  selectedIndex: number | null;
  onSelect: (index: number) => void;
  correctIndex?: number;
  romanian?: boolean;
  label?: string;
};

export function ChoiceOptions({
  options, selectedIndex, onSelect, correctIndex, romanian = true, label = "Варианты ответа",
}: ChoiceOptionsProps) {
  const group = useRef<HTMLDivElement>(null);
  const checked = correctIndex !== undefined;

  useEffect(() => {
    const element = group.current;
    if (!element || checked) return;

    const lesson = element.closest<HTMLDialogElement>("dialog.rl-ds-lesson");
    const scope = lesson ?? element.closest<HTMLElement>("[data-choice-shortcuts]") ?? element;
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("dialog") !== element.closest("dialog")) return;
      if (target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;

      const index = choiceShortcut(event, options.length);
      if (index === null) return;

      event.preventDefault();
      element.querySelector<HTMLButtonElement>(`button[aria-keyshortcuts="${index + 1}"]`)?.focus();
      onSelect(index);
    };

    scope.addEventListener("keydown", handleKey);
    return () => scope.removeEventListener("keydown", handleKey);
  }, [checked, onSelect, options.length]);

  return (
    <div ref={group} className="rl-ds-options" role="group" aria-label={label}>
      {options.map((text, index) => {
        const selected = index === selectedIndex;
        const marking = index === correctIndex ? "right" : checked && selected ? "wrong" : undefined;
        return (
          <Button
            key={index}
            className="rl-ds-option"
            aria-pressed={selected}
            aria-keyshortcuts={!checked && index < 4 ? String(index + 1) : undefined}
            data-mark={marking}
            disabled={checked}
            onClick={() => onSelect(index)}
          >
            <span className="rl-ds-option-number" aria-hidden="true">{index + 1}</span>
            {romanian ? <RomanianText>{text}</RomanianText> : <span>{text}</span>}
            {marking && (
              <span className="rl-ds-option-mark">
                <span aria-hidden="true">{marking === "right" ? "✓" : "✕"}</span>
                <span className="rl-ds-visually-hidden">
                  {marking === "right" ? "Правильный ответ" : "Неверный ответ"}
                </span>
              </span>
            )}
          </Button>
        );
      })}
    </div>
  );
}
