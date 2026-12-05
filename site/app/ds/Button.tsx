import type { ComponentPropsWithRef } from "react";

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: "secondary" | "primary" | "icon" | "go";
  /** `go` only: progress of the ring around the button, from 0 to 1. */
  progress?: number;
};

const RING_RADIUS = 62;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function GoRing({ progress }: { progress: number }) {
  const value = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  return (
    <span className="rl-ds-go-ring" aria-hidden="true">
      <svg viewBox="0 0 132 132" focusable="false">
        <circle className="rl-ds-go-track" cx="66" cy="66" r={RING_RADIUS} fill="none" strokeWidth="6" />
        <circle
          className="rl-ds-go-value"
          cx="66"
          cy="66"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${(value * RING_LENGTH).toFixed(2)} ${RING_LENGTH.toFixed(2)}`}
        />
      </svg>
      <span className="rl-ds-go-disc">
        <svg viewBox="0 0 24 24" focusable="false"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>
      </span>
    </span>
  );
}

export function Button({ variant = "secondary", type = "button", className, progress = 0, children, ...props }: ButtonProps) {
  const go = variant === "go";
  const percent = Math.round(Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0)) * 100);
  return (
    <button
      {...props}
      type={type}
      className={["rl-ds-button", className].filter(Boolean).join(" ")}
      data-variant={variant}
    >
      {go && <GoRing progress={progress} />}
      {children}
      {go && !props["aria-label"] && <span className="rl-ds-visually-hidden">{`, выполнено ${percent}%`}</span>}
    </button>
  );
}
