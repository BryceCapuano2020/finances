import type { ChangeRecord } from "../changes/types.ts";
import type { Op } from "../commands/types.ts";
import type { Steps } from "./carry.ts";
import type { MergeConflict } from "./merge-fields.ts";

export type LinkRow = { table: "transfer_pairs" | "payback_links"; row: ChangeRecord };

export interface LinkOutcome {
  carried: string[];
  conflicts: MergeConflict[];
}

const ENDS = {
  transfer_pairs: ["out_id", "in_id"],
  payback_links: ["charge_id", "payback_id"],
} as const;
const NAME = { transfer_pairs: "transfer", payback_links: "payback" } as const;
const ONE_PER_ROW = { transfer_pairs: [0, 1], payback_links: [1] } as const;

const decided = (l: LinkRow) => l.row.confirmed === 1 || l.row.dismissed === 1;

export const relinkMerged = (
  renamed: Map<string, string>,
  links: LinkRow[],
  results: Map<string, LinkOutcome>,
  steps: Steps,
) => {
  const ends = (l: LinkRow) => ENDS[l.table].map((e) => String(l.row[e]));
  const next = (l: LinkRow) => ends(l).map((id) => renamed.get(id) ?? id);
  const moves = (l: LinkRow) => ends(l).some((id) => renamed.has(id));
  const claims = (l: LinkRow) => {
    const to = next(l);
    const held = l.row.dismissed === 1 ? [] : ONE_PER_ROW[l.table];
    return [`${l.table}|${to}`, ...held.map((i) => `${l.table}|${i}|${to[i]}`)];
  };
  const sameAs = (a: LinkRow, b: LinkRow) =>
    `${next(a)}` === `${next(b)}` && a.row.dismissed === b.row.dismissed;
  const ranked = [...links].sort(
    (a, b) =>
      Number(decided(b)) - Number(decided(a)) ||
      Number(moves(a)) - Number(moves(b)) ||
      String(a.row.id).localeCompare(String(b.row.id)),
  );
  const winners = new Map<string, LinkRow>();
  const updates = new Map<LinkRow, Op>();
  for (const link of ranked) {
    const to = next(link);
    const key = { id: String(link.row.id) };
    const rival = claims(link)
      .map((claim) => winners.get(claim))
      .find((w) => w && (moves(w) || moves(link)));
    const removed = [link, ...(rival ? [rival] : [])].flatMap(ends).find((id) => renamed.has(id));
    const result = results.get(removed ?? "");
    const name = NAME[link.table];
    if (rival && !moves(link) && `${next(rival)}` === `${to}`) {
      updates.delete(rival);
      steps.relink.push({ kind: "delete", table: link.table, key: { id: String(rival.row.id) } });
      const { confirmed = null, dismissed = null } = rival.row;
      updates.set(link, {
        kind: "update",
        table: link.table,
        key,
        values: { confirmed, dismissed },
      });
      for (const claim of claims(rival)) winners.set(claim, link);
      continue;
    }
    if (to[0] === to[1] || rival) {
      steps.relink.push({ kind: "delete", table: link.table, key });
      if (rival && decided(link) && !sameAs(rival, link))
        result?.conflicts.push({
          field: name,
          kept: next(rival).join(" "),
          removed: to.join(" "),
        });
      continue;
    }
    for (const claim of claims(link)) winners.set(claim, link);
    if (!moves(link)) continue;
    const values = Object.fromEntries(ENDS[link.table].map((e, i) => [e, to[i] as string]));
    updates.set(link, { kind: "update", table: link.table, key, values });
    if (result && !result.carried.includes(name)) result.carried.push(name);
  }
  steps.relink.push(...updates.values());
};
