import { formatDollars } from "@finances/core";
import type { Upcoming } from "./recurring.ts";

export interface NeedItem {
  key: string;
  label: string;
  href: string;
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

export const needsYou = ({
  unreviewed,
  brokenBanks,
  dueSoon,
}: {
  unreviewed: number;
  brokenBanks: string[];
  dueSoon: Upcoming[];
}): NeedItem[] => {
  const items: NeedItem[] = [];
  if (unreviewed > 0) {
    items.push({
      key: "review",
      label: `${unreviewed} ${plural(unreviewed, "transaction", "transactions")} to review`,
      href: "#/transactions",
    });
  }
  for (const name of brokenBanks) {
    items.push({ key: `bank:${name}`, label: `${name} needs to reconnect`, href: "#/connections" });
  }
  if (dueSoon.length > 0) {
    const total = dueSoon.reduce((s, u) => s + Math.abs(u.stream.amountCents), 0);
    items.push({
      key: "bills",
      label: `${dueSoon.length} ${plural(dueSoon.length, "bill", "bills")} due in 7 days, ${formatDollars(total)}`,
      href: "#/recurring",
    });
  }
  return items;
};
