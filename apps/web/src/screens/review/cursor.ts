export const nextCursor = (done: boolean[], from: number): number | null => {
  const after = done.findIndex((isDone, i) => i > from && !isDone);
  const first = done.indexOf(false);
  return after >= 0 ? after : first >= 0 ? first : null;
};

export const upcoming = (done: boolean[], from: number): number[] => {
  const order = done.map((_, i) => i).filter((i) => i !== from);
  return [...order.filter((i) => i > from), ...order.filter((i) => i < from)].filter(
    (i) => !done[i],
  );
};

const NEXT_SHOWN = 4;

export const nextUp = (done: boolean[], from: number, count = NEXT_SHOWN): number[] =>
  upcoming(done, from).slice(0, count);
