import type { Category } from "@finances/core";

export const rowTone = (category: Category | undefined): "pos" | "muted" | "" =>
  category?.kind === "income" ? "pos" : category?.kind === "transfer" ? "muted" : "";
