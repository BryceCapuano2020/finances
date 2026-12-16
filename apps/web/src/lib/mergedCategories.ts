const merged = new Map<string, string>();

export const recordMerge = (from: string, into: string): void => {
  merged.set(from, into);
};

export const forgetMerge = (from: string): void => {
  merged.delete(from);
};

export const mergedInto = (id: string): string | undefined => {
  let at = merged.get(id);
  for (let hops = 0; at && merged.has(at) && hops < merged.size; hops++) at = merged.get(at);
  return at;
};
