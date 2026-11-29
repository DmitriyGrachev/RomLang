import type { ComponentPropsWithoutRef } from "react";

export type PanelProps = ComponentPropsWithoutRef<"div">;

export function Panel({ className, ...props }: PanelProps) {
  return <div {...props} className={["rl-ds-panel", className].filter(Boolean).join(" ")} />;
}
