"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./Button.tsx";

const verdicts = {
  ok: { icon: "✓", title: "Верно" },
  bad: { icon: "✕", title: "Неверно" },
  warn: { icon: "!", title: "Почти — не хватает диакритики" },
};

export type FeedbackBarProps = {
  state: "idle" | keyof typeof verdicts;
  title?: string;
  body?: ReactNode;
  actionLabel?: string;
  disabled?: boolean;
  onAction: () => void;
};

export function FeedbackBar({ state, title, body, actionLabel, disabled, onAction }: FeedbackBarProps) {
  const action = useRef<HTMLButtonElement>(null);
  const verdict = state === "idle" ? null : verdicts[state];

  useEffect(() => {
    if (state !== "idle" && !disabled && !action.current?.closest("dialog:not([open])")) {
      action.current?.focus({ preventScroll: true });
    }
  }, [state, disabled]);

  return (
    <footer className="rl-ds-feedback" data-state={state}>
      <div className="rl-ds-feedback-inner">
        {state === "ok" && (
          <span className="rl-ds-burst" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
        )}
        <div className="rl-ds-feedback-message">
          {verdict && <span className="rl-ds-verdict-icon" aria-hidden="true">{verdict.icon}</span>}
          <div className="rl-ds-feedback-copy" key={state}>
            <div role="status" aria-atomic="true">{title ?? verdict?.title}</div>
            {body}
          </div>
        </div>
        <Button ref={action} variant="primary" data-verdict-action={verdict ? "" : undefined} disabled={disabled} onClick={onAction}>
          {actionLabel ?? (verdict ? "Дальше" : "Проверить")}
        </Button>
      </div>
    </footer>
  );
}
