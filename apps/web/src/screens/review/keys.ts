export type Mode = "card" | "payback" | "picker";

export type Command =
  | { type: "pick"; index: number }
  | { type: "other" }
  | { type: "confirm" }
  | { type: "rule" }
  | { type: "payback" }
  | { type: "exclude" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "undo" }
  | { type: "candidate"; index: number }
  | { type: "noMatch" }
  | { type: "close" };

export interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  typing: boolean;
}

const CARD: Record<string, Command> = {
  "/": { type: "other" },
  e: { type: "confirm" },
  r: { type: "rule" },
  p: { type: "payback" },
  x: { type: "exclude" },
  j: { type: "next" },
  k: { type: "prev" },
  arrowdown: { type: "next" },
  arrowup: { type: "prev" },
};

const digit = (key: string): number | null => (/^[1-9]$/.test(key) ? Number(key) - 1 : null);

export const commandFor = (e: KeyLike, mode: Mode): Command | null => {
  if (e.typing) return null;
  const key = e.key.toLowerCase();
  if ((e.metaKey || e.ctrlKey) && key === "z" && mode !== "picker") return { type: "undo" };
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  if (key === "escape") return mode === "card" ? null : { type: "close" };
  const index = digit(key);
  if (mode === "picker") return null;
  if (mode === "payback") {
    if (index !== null) return { type: "candidate", index };
    return key === "n" ? { type: "noMatch" } : null;
  }
  if (index !== null && index < 3) return { type: "pick", index };
  return CARD[key] ?? null;
};
