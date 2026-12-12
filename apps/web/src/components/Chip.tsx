import type { ReactNode } from "react";

export type ChipTone = "neutral" | "accent" | "pos" | "neg" | "caution" | "dashed";

export const Chip = ({ tone = "neutral", children }: { tone?: ChipTone; children: ReactNode }) => (
  <span className={`chip ${tone === "neutral" ? "" : tone}`.trim()}>{children}</span>
);
