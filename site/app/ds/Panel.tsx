import type { ComponentPropsWithoutRef } from "react";

export type PanelProps = ComponentPropsWithoutRef<"div"> & {
  /** `glass` (default): translucent surface over the sky. `solid`: opaque surface for dense content. */
  variant?: "glass" | "solid";
};

export function Panel({ className, variant = "glass", ...props }: PanelProps) {
  return <div {...props} className={["rl-ds-panel", className].filter(Boolean).join(" ")} data-variant={variant} />;
}
