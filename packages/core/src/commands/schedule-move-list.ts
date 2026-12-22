import { formatSigned } from "../money.ts";
import type { MoveLine } from "./schedule-move.ts";

export const described = ({ cadence: c }: NonNullable<MoveLine["entry"]>) => {
  if (c.every === "half-month") return "twice a month";
  if (c.every === "unknown") return "cadence unknown";
  return `every ${c.interval} ${c.every}`;
};

const entryText = ({ entry }: MoveLine) =>
  entry
    ? [
        entry.state,
        entry.kind,
        entry.name,
        formatSigned(entry.amountCents, { cents: true }),
        described(entry),
        `next ${entry.anchor}`,
        ...(entry.endsOn ? [`ends ${entry.endsOn}`] : []),
        ...(entry.payees.length > 1 ? [`also ${entry.payees.slice(1).join(", ")}`] : []),
      ].join("  ")
    : "none";

export const moveListing = (lines: MoveLine[]): string =>
  [...lines]
    .sort((a, b) => a.merchant.localeCompare(b.merchant) || a.key.localeCompare(b.key))
    .map((l) => [`${l.old}  ${l.merchant}`, `${l.outcome} (${l.why})`, entryText(l)].join("  |  "))
    .join("\n");
