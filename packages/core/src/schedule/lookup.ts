export const byName = <T>(items: readonly T[], namesOf: (item: T) => Iterable<string>) => {
  const places = new Map<string, number[]>();
  items.forEach((item, at) => {
    for (const name of namesOf(item)) {
      const found = places.get(name);
      if (!found) places.set(name, [at]);
      else if (found.at(-1) !== at) found.push(at);
    }
  });
  return (names: Iterable<string>): T[] => {
    let only: number[] | undefined;
    let union: Set<number> | undefined;
    for (const name of names) {
      const at = places.get(name);
      if (!at || at === only) continue;
      if (!only) only = at;
      else union = new Set([...(union ?? only), ...at]);
    }
    const found = union ? [...union].sort((a, b) => a - b) : (only ?? []);
    return found.map((at) => items[at] as T);
  };
};
