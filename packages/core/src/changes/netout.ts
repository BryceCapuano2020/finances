interface SessionBatch {
  id: string;
  undoes?: string;
  undoneBy?: string;
}

export const netOutSession = <B extends SessionBatch>(batches: B[]): B[] => {
  const ids = new Set(batches.map((x) => x.id));
  const netted = new Set<string>();
  for (const x of batches) {
    if (x.undoes && !x.undoneBy && ids.has(x.undoes)) {
      netted.add(x.id);
      netted.add(x.undoes);
    }
  }
  return batches.filter((x) => !netted.has(x.id));
};
