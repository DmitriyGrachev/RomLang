"use client";

import { useId, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { useModal } from "./useModal.ts";

export type DrawerPanelProps = {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  closeLabel?: string;
  children?: ReactNode;
};

export function DrawerPanel({ open, title, onClose, closeLabel = "Закрыть учебник", children }: DrawerPanelProps) {
  const dialog = useModal(open);
  const titleId = useId();

  return (
    <dialog
      className="rl-ds rl-ds-drawer"
      ref={dialog}
      aria-labelledby={titleId}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="rl-ds-drawer-grid">
        <header className="rl-ds-drawer-top">
          <h2 id={titleId}>{title}</h2>
          <Button variant="icon" aria-label={closeLabel} onClick={onClose}>
            <span aria-hidden="true">✕</span>
          </Button>
        </header>
        <article className="rl-ds-drawer-article">{children}</article>
      </div>
    </dialog>
  );
}
