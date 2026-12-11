import { useData } from "../data.tsx";
import { reviewCount } from "../lib/groupByDay.ts";

export const ROUTES = [
  { path: "/", label: "Dashboard" },
  { path: "/accounts", label: "Accounts" },
  { path: "/transactions", label: "Transactions" },
  { path: "/cash-flow", label: "Cash flow" },
  { path: "/budget", label: "Budget" },
  { path: "/recurring", label: "Recurring" },
  { path: "/categories", label: "Categories" },
  { path: "/rules", label: "Rules" },
  { path: "/goals", label: "Goals" },
  { path: "/insights", label: "Insights" },
  { path: "/sleeve", label: "Sleeve" },
  { path: "/connections", label: "Connections" },
] as const;

export const Nav = ({ route }: { route: string }) => {
  const { snapshot, insights } = useData();
  const badge = (path: string): { text: string; hot: boolean } | null => {
    if (path === "/transactions") {
      const n = reviewCount(snapshot.transactions);
      return n ? { text: String(n), hot: true } : null;
    }
    if (path === "/insights" && insights.length)
      return { text: String(insights.length), hot: false };
    return null;
  };
  return (
    <nav className="nav" aria-label="Main">
      <div className="brand">
        <span className="logo" />
        <span>Finances</span>
      </div>
      {ROUTES.map((r) => {
        const b = badge(r.path);
        return (
          <a key={r.path} href={`#${r.path}`} aria-current={route === r.path ? "page" : undefined}>
            {r.label}
            {b ? <span className={`num badge ${b.hot ? "hot" : ""}`}>{b.text}</span> : null}
          </a>
        );
      })}
    </nav>
  );
};
