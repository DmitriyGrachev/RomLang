"use client";

import { useEffect, useRef, type RefObject } from "react";

export function useModal(open: boolean, initialFocus?: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;

    let active = true;
    function show() {
      if (!active || !dialog || dialog.open) return;
      dialog.showModal();
      initialFocus?.current?.focus({ preventScroll: true });
    }

    // Child effects run first. Open the article after the lesson enters the top layer.
    if (dialog.parentElement?.closest("dialog:not([open])")) queueMicrotask(show);
    else show();

    return () => {
      active = false;
      if (dialog.open) dialog.close();
    };
  }, [open, initialFocus]);

  return ref;
}
