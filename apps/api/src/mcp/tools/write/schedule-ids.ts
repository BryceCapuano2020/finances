import { argsHash } from "../../limits.ts";

const TRIES = 50;

const uuid = (hex: string) =>
  [8, 4, 4, 4, 12]
    .map((length, i, all) => {
      const from = all.slice(0, i).reduce((a, b) => a + b, 0);
      return hex.slice(from, from + length);
    })
    .join("-");

/** A dry run and the call after it are planned apart, so a new id comes from the item itself. */
export const newScheduleIds = async (
  items: Record<string, unknown>[],
  connectionId: string,
  taken: (ids: string[]) => Promise<string[]>,
): Promise<string[]> => {
  const used = new Set<string>();
  const ids: string[] = [];
  for (const item of items) {
    const candidates = await Promise.all(
      Array.from({ length: TRIES }, async (_, n) => {
        const hash = await argsHash(connectionId, { item, n });
        return `manual:${uuid(hash)}`;
      }),
    );
    for (const id of await taken(candidates)) used.add(id);
    const id = candidates.find((c) => !used.has(c)) ?? `manual:${crypto.randomUUID()}`;
    used.add(id);
    ids.push(id);
  }
  return ids;
};
