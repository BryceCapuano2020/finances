import { reviewQueue } from "@finances/core";
import { ChevronRight, Inbox } from "lucide-react";
import { useData } from "../../data.tsx";
import { bannerLabels, needsYou } from "../../lib/needsYou.ts";

export const NeedsBanner = () => {
  const { snapshot, plaidItems, insights } = useData();
  const queue = reviewQueue(snapshot);
  const paybacks = queue.filter((i) => i.kind === "payback").length;
  const items = needsYou({
    unreviewed: queue.length - paybacks,
    brokenBanks: plaidItems.filter((i) => i.error).map((i) => i.institutionName),
    dueSoon: [],
    paybacks,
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
