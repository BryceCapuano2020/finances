export const nextCursor = (done: boolean[], from: number): number | null => {
  const after = done.findIndex((isDone, i) => i > from && !isDone);
  const first = done.indexOf(false);
  return after >= 0 ? after : first >= 0 ? first : null;
};
