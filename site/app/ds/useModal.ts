"use client";

import { useEffect, useRef } from "react";

export function useModal(open: boolean, initialFocus?: (dialog: HTMLDialogElement) => HTMLElement | null) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;

    let active = true;
    let opener: Element | null = null;
    function show() {
      if (!active || !dialog || dialog.open) return;
      opener = document.activeElement;
      dialog.showModal();
      initialFocus?.(dialog)?.focus({ preventScroll: true });
    }

    // Child effects run first. Open the article after the lesson enters the top layer.
    if (dialog.parentElement?.closest("dialog:not([open])")) queueMicrotask(show);
    else show();

    return () => {
      active = false;
      if (dialog.open) dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, initialFocus]);

  return ref;
}
