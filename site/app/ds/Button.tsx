import type { ComponentPropsWithRef } from "react";

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: "secondary" | "primary" | "icon";
};

export function Button({ variant = "secondary", type = "button", className, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={["rl-ds-button", className].filter(Boolean).join(" ")}
      data-variant={variant}
    />
  );
}
