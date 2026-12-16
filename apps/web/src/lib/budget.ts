import type { Category } from "@finances/core";

export type Tone = "good" | "warn" | "bad" | "accent";

const isBudgeted = (c: Category): boolean => !c.disabled && c.kind === "expense";

export const turnedOff = (categories: Category[], off: string[]): Category[] =>
  categories.filter((c) => isBudgeted(c) && off.includes(c.id));
