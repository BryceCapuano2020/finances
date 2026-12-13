import { ChevronRight, Inbox } from "lucide-react";
import { useData } from "../../data.tsx";
import { bannerLinks, needsYou } from "../../lib/needsYou.ts";
import { needsReviewCount } from "../../lib/reviewCount.ts";

export const NeedsBanner = () => {
  const { snapshot, plaidItems, insights } = useData();
  const items = needsYou({
    unreviewed: needsReviewCount(snapshot),
    brokenBanks: plaidItems.filter((i) => i.error).map((i) => i.institutionName),
    dueSoon: [],
    insights: insights.length,
  });
  if (items.length === 0) return null;
  return (
    <nav className="banner" aria-label="Needs you">
      <span className="banner-icon">
        <Inbox size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className="banner-title">Needs you</span>
      <span className="banner-labels">
        {bannerLinks(items).map((l) => (
          <a key={l.label} href={l.href} className={l.broken ? "broken" : ""}>
            {l.label}
          </a>
        ))}
      </span>
      <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" className="banner-chev" />
    </nav>
  );
};
