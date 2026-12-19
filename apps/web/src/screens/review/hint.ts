import type { Command } from "./keys.ts";

export interface Hint {
  txId: string;
  command: Command;
}

const sameCommand = (a: Command, b: Command): boolean =>
  a.type === b.type && (a.type !== "pick" || a.index === (b as typeof a).index);

// Hovering a button and then pressing it sets the hint twice. Returning the old object the second
// time lets React skip the render, which would otherwise rebuild the spent preview inside the click.
export const nextHint = (prev: Hint | null, txId: string, command: Command): Hint =>
  prev && prev.txId === txId && sameCommand(prev.command, command) ? prev : { txId, command };
