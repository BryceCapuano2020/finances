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
  paybacks = 0,
  insights = 0,
}: {
  unreviewed: number;
  brokenBanks: string[];
  dueSoon: Upcoming[];
  paybacks?: number;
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
  if (paybacks > 0) {
    const label = `${paybacks} ${plural(paybacks, "payback", "paybacks")} to link`;
    items.push({
      key: "paybacks",
      label,
      count: paybacks,
      short: label,
      row: "Paybacks to link",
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

export const bannerLabels = (items: NeedItem[]): string[] => {
  const labels: string[] = [];
  const broken = items.filter((i) => i.broken).length;
  for (const i of items) {
    if (i.broken) {
      if (labels.every((l) => !l.endsWith("reconnect"))) labels.push(`${broken} reconnect`);
    } else labels.push(i.short);
  }
  return labels;
};
