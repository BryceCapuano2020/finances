export const nextCursor = (done: boolean[], from: number): number | null => {
  const after = done.findIndex((isDone, i) => i > from && !isDone);
  const first = done.indexOf(false);
  return after >= 0 ? after : first >= 0 ? first : null;
};

// Open items after the cursor. The strip never wraps, so on the last card it is empty and the
// Next button is off. Resolving a card can still send the cursor back to a skipped one (nextCursor).
export const upcoming = (done: boolean[], from: number): number[] =>
  done.map((_, i) => i).filter((i) => i > from && !done[i]);

const NEXT_SHOWN = 4;

export const nextUp = (done: boolean[], from: number, count = NEXT_SHOWN): number[] =>
  upcoming(done, from).slice(0, count);

export interface SavedCursor {
  id: string;
  index: number;
  done: boolean;
}

export const restoreCursor = (
  ids: string[],
  done: boolean[],
  saved: SavedCursor | null,
): number | null => {
  const at = saved ? ids.indexOf(saved.id) : -1;
  if (at >= 0 && (saved?.done || !done[at])) return at;
  return nextCursor(done, saved ? (at >= 0 ? at : saved.index - 1) : -1);
};
