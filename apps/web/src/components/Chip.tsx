import type { ReactNode } from "react";

export type ChipTone = "neutral" | "accent" | "pos" | "neg" | "caution" | "dashed";

export const Chip = ({
  tone = "neutral",
  children,
  focusRef,
}: {
  tone?: ChipTone;
  children: ReactNode;
  /** Makes the chip focusable by script only, so a pressed button can hand focus to it. */
  focusRef?: (el: HTMLElement | null) => void;
}) => (
  <span
    className={`chip ${tone === "neutral" ? "" : tone}`.trim()}
    ref={focusRef}
    tabIndex={focusRef ? -1 : undefined}
  >
    {children}
  </span>
);
