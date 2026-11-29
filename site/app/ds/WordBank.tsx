"use client";

import { useRef } from "react";
import { Button } from "./Button.tsx";
import { RomanianText } from "./RomanianText.tsx";

export type WordBankProps = {
  tokens: readonly string[];
  selectedIndices: readonly number[];
  onChange: (indices: number[]) => void;
  checked?: boolean;
};

export function WordBank({ tokens, selectedIndices, onChange, checked }: WordBankProps) {
  const bank = useRef<HTMLDivElement>(null);
  const used = new Set(selectedIndices);

  function remove(index: number) {
    bank.current?.querySelector<HTMLButtonElement>(`[data-token-index="${index}"]`)?.focus();
    onChange(selectedIndices.filter((selected) => selected !== index));
  }

  return (
    <div className="rl-ds-word-bank">
      <div className="rl-ds-slot" role="group" aria-label="Собранная фраза">
        {selectedIndices.map((index) => (
          <Button
            key={index}
            disabled={checked}
            aria-label={`Убрать «${tokens[index]}»`}
            onClick={() => remove(index)}
          >
            <RomanianText>{tokens[index]}</RomanianText>
          </Button>
        ))}
      </div>
      <div ref={bank} className="rl-ds-bank" role="group" aria-label="Слова для фразы">
        {tokens.map((text, index) => (
          <Button
            key={index}
            data-token-index={index}
            aria-disabled={used.has(index) || undefined}
            disabled={checked}
            onClick={() => {
              if (!used.has(index)) onChange([...selectedIndices, index]);
            }}
          >
            <RomanianText>{text}</RomanianText>
          </Button>
        ))}
      </div>
    </div>
  );
}
