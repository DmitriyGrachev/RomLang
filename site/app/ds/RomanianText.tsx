import type { ComponentPropsWithoutRef } from "react";

export type RomanianTextProps = Omit<ComponentPropsWithoutRef<"span">, "lang">;

export function RomanianText({ className, ...props }: RomanianTextProps) {
  return <span {...props} lang="ro" className={["rl-ds-ro", className].filter(Boolean).join(" ")} />;
}
