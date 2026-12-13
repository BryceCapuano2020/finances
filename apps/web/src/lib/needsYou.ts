import { formatDollars } from "@finances/core";
import type { Upcoming } from "./recurring.ts";

export interface NeedItem {
  key: string;
  label: string;
  href: string;
  dot?: boolean;
  count: number;
  short: string;
  row: string;
  broken?: boolean;
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

export const needsYou = ({
  unreviewed,
  brokenBanks,
  dueSoon,
  insights = 0,
}: {
  unreviewed: number;
  brokenBanks: string[];
  dueSoon: Upcoming[];
  insights?: number;
}): NeedItem[] => {
  const items: NeedItem[] = [];
  if (unreviewed > 0) {
    items.push({
      key: "review",
      label: `${unreviewed} to review`,
      count: unreviewed,
      short: `${unreviewed} to review`,
      row: "To review",
      href: "#/review",
    });
  }
  if (insights > 0) {
    const label = `${insights} ${plural(insights, "insight", "insights")}`;
    items.push({
      key: "insights",
      label,
      count: insights,
      short: label,
      row: "Insights",
      href: "#/review",
    });
  }
  for (const name of brokenBanks) {
    items.push({
      key: `bank:${name}`,
      label: `Reconnect ${name}`,
      count: 1,
      short: "1 reconnect",
      row: `Reconnect ${name}`,
      broken: true,
      href: "#/settings/connections",
      dot: true,
    });
  }
  if (dueSoon.length > 0) {
    const total = dueSoon.reduce((s, u) => s + Math.abs(u.stream.amountCents), 0);
    items.push({
      key: "bills",
      label: `${dueSoon.length} ${plural(dueSoon.length, "bill", "bills")} due ${formatDollars(total)}`,
      count: dueSoon.length,
      short: `${dueSoon.length} ${plural(dueSoon.length, "bill", "bills")} due`,
      row: `${plural(dueSoon.length, "Bill", "Bills")} due ${formatDollars(total)}`,
      href: "#/plan",
    });
  }
  return items;
};

export const bannerLinks = (
  items: NeedItem[],
): { label: string; href: string; broken: boolean }[] => {
  const links: { label: string; href: string; broken: boolean }[] = [];
  const broken = items.filter((i) => i.broken).length;
  for (const i of items) {
    if (!i.broken) links.push({ label: i.short, href: i.href, broken: false });
    else if (links.every((l) => !l.broken)) {
      links.push({ label: `${broken} reconnect`, href: i.href, broken: true });
    }
  }
  return links;
};
