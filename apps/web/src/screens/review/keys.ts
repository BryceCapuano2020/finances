export type Mode = "card" | "picker";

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
  | { type: "close" };

export interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  typing: boolean;
  chord: boolean;
  repeat?: boolean;
}

const CARD: Record<string, Command> = {
  o: { type: "other" },
  e: { type: "confirm" },
  r: { type: "rule" },
  p: { type: "payback" },
  x: { type: "exclude" },
  j: { type: "next" },
  k: { type: "prev" },
  arrowdown: { type: "next" },
  arrowup: { type: "prev" },
  arrowright: { type: "next" },
  arrowleft: { type: "prev" },
};

const REPEATABLE = new Set<Command["type"]>(["next", "prev"]);

const digit = (key: string): number | null => (/^[1-9]$/.test(key) ? Number(key) - 1 : null);

export const commandFor = (e: KeyLike, mode: Mode): Command | null => {
  if (e.typing || e.chord) return null;
  const key = e.key.toLowerCase();
  if ((e.metaKey || e.ctrlKey) && key === "z") {
    const plain = !e.shiftKey && !e.altKey;
    return plain && mode !== "picker" ? { type: "undo" } : null;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  if (key === "escape") return mode === "card" ? null : { type: "close" };
  const index = digit(key);
  if (mode === "picker") return null;
  if (index !== null && index < 3) return e.repeat ? null : { type: "pick", index };
  const command = CARD[key] ?? null;
  return e.repeat && command && !REPEATABLE.has(command.type) ? null : command;
};
