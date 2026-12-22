import type { Candidate } from "./candidates.ts";
import type { ScheduleEntry } from "./types.ts";

const DISTANCES = 1024;
const DAYS = 131_072;
const ENTRIES = 65_536;

const orderOfIds = (entries: ScheduleEntry[]) => {
  const order = new Map<string, number>();
  for (const id of entries.map((e) => e.id).sort((a, b) => a.localeCompare(b))) {
    if (!order.has(id)) order.set(id, order.size);
  }
  return order;
};

/**
 * Best first: matched by name, on amount, closest entry, nearest date, then the earlier due date,
 * payment and id. Equal candidates keep their order.
 */
export const byPreference = (all: Candidate[], entries: ScheduleEntry[]): Candidate[] => {
  const order = orderOfIds(entries);
  const equals = new Map<number, Candidate[]>();
  for (const c of all) {
    const fit = (Number(c.byCategory) * 2 + Number(c.offAmount)) * 2 + c.rank;
    const dates = ((fit * DISTANCES + c.distance) * DAYS + c.due.day) * 2 + Number(c.paidAfter);
    const key = dates * ENTRIES + (order.get(c.entry.id) ?? 0);
    const found = equals.get(key);
    if (found) found.push(c);
    else equals.set(key, [c]);
  }
  const keys = Float64Array.from(equals.keys()).sort();
  return Array.from(keys, (key) => equals.get(key) as Candidate[]).flat();
};
