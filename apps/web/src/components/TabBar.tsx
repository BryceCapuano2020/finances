import { Ellipsis, Home, Landmark, PiggyBank, Receipt } from "lucide-react";
import { useState } from "react";
import { NAV_GROUPS, SYSTEM_ITEM } from "./nav.ts";

const TABS = [
  { path: "/", label: "Home", icon: Home },
  { path: "/transactions", label: "Transactions", icon: Receipt },
  { path: "/budget", label: "Budget", icon: PiggyBank },
  { path: "/accounts", label: "Accounts", icon: Landmark },
];

const MORE_PATHS = new Set(["/cash-flow", "/goals", "/categories", "/rules", "/connections"]);

export const TabBar = ({ route }: { route: string }) => {
  const [open, setOpen] = useState(false);
  const more = [...NAV_GROUPS.flatMap((g) => g.items), SYSTEM_ITEM].filter((i) =>
    MORE_PATHS.has(i.path),
  );
  return (
    <>
      {open ? (
        <div className="sheet">
          <div className="drawer-grabber" aria-hidden="true" />
          {more.map((item) => (
            <a key={item.path} href={`#${item.path}`} onClick={() => setOpen(false)}>
              <item.icon size={18} strokeWidth={1.75} aria-hidden="true" />
              {item.label}
            </a>
          ))}
        </div>
      ) : null}
      <nav className="tabbar" aria-label="Tabs">
        {TABS.map((t) => (
          <a key={t.path} href={`#${t.path}`} aria-current={route === t.path ? "page" : undefined}>
            <t.icon size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>{t.label}</span>
          </a>
        ))}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Ellipsis size={20} strokeWidth={1.75} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
    </>
  );
};
