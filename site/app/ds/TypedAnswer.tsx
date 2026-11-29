"use client";

import { useLayoutEffect, useRef } from "react";
import { insertAtSelection } from "../../lib/course/ds-keyboard.ts";
import { Button } from "./Button.tsx";

const diacritics = ["ă", "â", "î", "ș", "ț"];

export type TypedAnswerProps = {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  readOnly?: boolean;
  invalid?: boolean;
};

export function TypedAnswer({ value, onChange, label = "Ваш ответ", readOnly, invalid }: TypedAnswerProps) {
  const input = useRef<HTMLInputElement>(null);
  const selection = useRef<{ value: string; caret: number } | null>(null);

  useLayoutEffect(() => {
    const next = selection.current;
    selection.current = null;
    if (next?.value === value) input.current?.setSelectionRange(next.caret, next.caret);
  }, [value]);

  function insert(character: string) {
    const field = input.current;
    if (!field || readOnly) return;

    const next = insertAtSelection(value, character, field.selectionStart, field.selectionEnd);
    field.focus({ preventScroll: true });
    if (next.value === value) {
      field.setSelectionRange(next.caret, next.caret);
      return;
    }
    selection.current = next;
    onChange(next.value);
  }

  return (
    <div className="rl-ds-typed">
      <input
        ref={input}
        data-autofocus=""
        className="rl-ds-input"
        type="text"
        value={value}
        readOnly={readOnly}
        lang="ro"
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
      <div role="group" aria-label="Румынские буквы" className="rl-ds-keys">
        <span>Нет румынской раскладки?</span>
        {diacritics.map((character) => (
          <Button key={character} lang="ro" disabled={readOnly} onClick={() => insert(character)}>
            {character}
          </Button>
        ))}
      </div>
    </div>
  );
}
