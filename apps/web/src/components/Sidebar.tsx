import { Search } from "lucide-react";
import { NAV_GROUPS, type NavItem, SYSTEM_ITEM } from "./nav.ts";

const Link = ({
  item,
  route,
  badge,
}: {
  item: NavItem;
  route: string;
  badge?: number | undefined;
}) => (
  <a href={`#${item.path}`} aria-current={route === item.path ? "page" : undefined}>
    <item.icon size={18} strokeWidth={1.75} aria-hidden="true" />
    <span>{item.label}</span>
    {badge ? <span className="badge">{badge}</span> : null}
  </a>
);

export const Sidebar = ({
  route,
  review,
  demo,
  onSearch,
}: {
  route: string;
  review?: number | undefined;
  demo: boolean;
  onSearch: () => void;
}) => (
  <nav className="nav" aria-label="Main">
    <div className="brand">
      <span>Finances</span>
      {demo ? <span className="chip accent">Demo</span> : null}
    </div>
    <button type="button" className="nav-search" onClick={onSearch}>
      <Search size={16} strokeWidth={1.75} aria-hidden="true" />
      <span>Search</span>
      <kbd>Ctrl K</kbd>
    </button>
    {NAV_GROUPS.map((g) => (
      <div className="nav-group" key={g.name}>
        <div className="nav-heading">{g.name}</div>
        {g.items.map((item) => (
          <Link
            key={item.path}
            item={item}
            route={route}
            badge={item.path === "/transactions" ? review : undefined}
          />
        ))}
      </div>
    ))}
    <div className="nav-system">
      <Link item={SYSTEM_ITEM} route={route} />
    </div>
  </nav>
);
