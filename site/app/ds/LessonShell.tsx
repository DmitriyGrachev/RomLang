"use client";

import { useCallback, useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { isLessonShortcut } from "../../lib/course/ds-keyboard.ts";
import { Button } from "./Button.tsx";
import { FeedbackBar, type FeedbackBarProps } from "./FeedbackBar.tsx";
import { ProgressSegments, type SegmentState } from "./ProgressSegments.tsx";
import { useModal } from "./useModal.ts";

export type LessonShellProps = {
  title: string;
  steps: readonly SegmentState[];
  stepKey: string | number;
  /** Optional «3 из 12» label for the current step (visual only: the segments already announce it). */
  counter?: string;
  feedback: FeedbackBarProps;
  onClose: () => void;
  children?: ReactNode;
};

export function LessonShell({ title, steps, stepKey, counter, feedback, onClose, children }: LessonShellProps) {
  const stage = useRef<HTMLDivElement>(null);
  const getLessonFocus = useCallback((element: HTMLDialogElement) => {
    const action = element.querySelector<HTMLButtonElement>(
      ":scope > .rl-ds-lesson-grid > .rl-ds-feedback button[data-verdict-action]:enabled",
    );
    const input = stage.current?.querySelector<HTMLElement>("[data-autofocus]:not(:disabled):not([hidden])");
    return action ?? input ?? stage.current;
  }, []);
  const dialog = useModal(true, getLessonFocus);
  const previousStep = useRef(stepKey);

  useEffect(() => {
    if (previousStep.current === stepKey) return;
    previousStep.current = stepKey;
    if (stage.current) stage.current.scrollTop = 0;
    if (dialog.current?.open) getLessonFocus(dialog.current)?.focus({ preventScroll: true });
  }, [stepKey, dialog, getLessonFocus]);

  function handleEnter(event: KeyboardEvent<HTMLDialogElement>) {
    const target = event.target;
    if (event.key !== "Enter" || !(target instanceof Element) ||
      target.closest("dialog") !== event.currentTarget) return;

    if (event.repeat) {
      event.preventDefault();
      return;
    }
    if (!isLessonShortcut(event.nativeEvent) || event.defaultPrevented) return;

    if (target.closest("textarea, select, [contenteditable]:not([contenteditable='false']), a[href], summary")) return;
    const button = target.closest("button, [role='button']");
    if (button && !button.matches(".rl-ds-option[aria-pressed='true'], [data-token-index][aria-disabled='true']")) return;

    event.preventDefault();
    if (!feedback.disabled) feedback.onAction();
  }

  return (
    <dialog
      ref={dialog}
      className="rl-ds rl-ds-lesson"
      aria-label={title}
      aria-modal="true"
      onKeyDown={handleEnter}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="rl-ds-lesson-grid">
        <header className="rl-ds-lesson-top">
          <Button variant="icon" aria-label="Выйти из урока" onClick={onClose}>
            <span aria-hidden="true">✕</span>
          </Button>
          <span className="rl-ds-lesson-title">{title}</span>
          <ProgressSegments steps={steps} />
          {counter && <span className="rl-ds-lesson-counter" aria-hidden="true">{counter}</span>}
        </header>
        <div className="rl-ds-stage" ref={stage} tabIndex={-1}>
          <div className="rl-ds-step">{children}</div>
        </div>
        <FeedbackBar {...feedback} />
      </div>
    </dialog>
  );
}
