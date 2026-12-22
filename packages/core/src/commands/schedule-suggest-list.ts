import type { IsoDate, Snapshot } from "../domain.ts";
import { formatSigned } from "../money.ts";
import { suggestions } from "../schedule/index.ts";
import { described } from "./schedule-move-list.ts";
import { chargesOf } from "./schedule-refresh.ts";

export const suggestListing = (snapshot: Snapshot, today: IsoDate): string =>
  suggestions(chargesOf(snapshot), [], today, snapshot.categories)
    .sort(
      (a, b) =>
        (a.entry.strength ?? "").localeCompare(b.entry.strength ?? "") ||
        a.entry.name.localeCompare(b.entry.name),
    )
    .map(({ entry, why }) =>
      [
        entry.kind,
        entry.name,
        formatSigned(entry.amountCents, { cents: true }) + (entry.amountVaries ? " varies" : ""),
        described(entry),
        entry.cadence.every === "unknown" ? `seen ${entry.anchor}` : `next ${entry.anchor}`,
        entry.strength,
        why,
      ].join("  "),
    )
    .join("\n");
