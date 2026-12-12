import { reviewQueue } from "@finances/core";
import { ChevronRight, Inbox } from "lucide-react";
import { useData } from "../../data.tsx";
import { reviewCount } from "../../lib/groupByDay.ts";
import { bannerLabels, needsYou } from "../../lib/needsYou.ts";
import { upcoming } from "../../lib/recurring.ts";

const BILL_DAYS = 7;

export const NeedsBanner = () => {
  const { snapshot, plaidItems, today, insights } = useData();
  const items = needsYou({
    unreviewed: reviewCount(snapshot.transactions),
    brokenBanks: plaidItems.filter((i) => i.error).map((i) => i.institutionName),
    dueSoon: upcoming(snapshot.recurring, today, BILL_DAYS, snapshot.categories).filter(
      (u) => !u.income,
    ),
    paybacks: reviewQueue(snapshot).filter((i) => i.kind === "payback").length,
    insights: insights.length,
  });
  if (items.length === 0) return null;
  const broken = items.some((i) => i.broken);
  return (
    <a className={`banner ${broken ? "broken" : ""}`} href="#/review">
      <span className="banner-icon">
        <Inbox size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className="banner-title">Needs you</span>
      <span className="banner-labels">
        {bannerLabels(items).map((l) => (
          <span key={l}>{l}</span>
        ))}
      </span>
      <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" className="banner-chev" />
    </a>
  );
};
