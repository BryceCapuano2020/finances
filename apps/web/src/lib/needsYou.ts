import { formatDollars } from "@finances/core";
import type { Upcoming } from "./recurring.ts";

export interface NeedItem {
  key: string;
  label: string;
  href: string;
  dot?: boolean;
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
      label: `${unreviewed} to review`,
      href: "#/transactions",
    });
  }
  for (const name of brokenBanks) {
    items.push({
      key: `bank:${name}`,
      label: `Reconnect ${name}`,
      href: "#/connections",
      dot: true,
    });
  }
  if (dueSoon.length > 0) {
    const total = dueSoon.reduce((s, u) => s + Math.abs(u.stream.amountCents), 0);
    items.push({
      key: "bills",
      label: `${dueSoon.length} ${plural(dueSoon.length, "bill", "bills")} due ${formatDollars(total)}`,
      href: "#/recurring",
    });
  }
  return items;
};
