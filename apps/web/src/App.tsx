import { roomFigures } from "@finances/core";
import { type ReactNode, useEffect, useMemo } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { LayerOverlays, LayersProvider } from "./components/Layers.tsx";
import { OfflineStrip } from "./components/OfflineStrip.tsx";
import { shortMonth } from "./components/RoomFigure.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { Skeleton } from "./components/Skeleton.tsx";
import { RoomHeader } from "./components/SubNav.tsx";
import { SyncPill } from "./components/SyncPill.tsx";
import { TabBar } from "./components/TabBar.tsx";
import { ToastProvider } from "./components/Toast.tsx";
import { DataProvider, useData } from "./data.tsx";
import { pageTitle } from "./lib/hashRoute.ts";
import { coreSnapshot } from "./lib/merchant.ts";
import { navBadges } from "./lib/navBadges.ts";
import { netWorthSeries, staleAccounts } from "./lib/networth.ts";
import { attentionCount } from "./lib/plaid.ts";
import { needsReviewCount } from "./lib/reviewCount.ts";
import { monthEndLine } from "./lib/wealthLine.ts";
import { useLocation, useRoute, useRouteEffects } from "./router.ts";
import { Accounts } from "./screens/Accounts.tsx";
import { Budget } from "./screens/Budget.tsx";
import { Categories } from "./screens/Categories.tsx";
import { Connections } from "./screens/Connections.tsx";
import { Dashboard } from "./screens/Dashboard.tsx";
import { Goals } from "./screens/Goals.tsx";
import { Rules } from "./screens/Rules.tsx";
import { Review } from "./screens/review/Review.tsx";
import { Transactions } from "./screens/Transactions.tsx";

const SCREENS: Record<string, () => React.JSX.Element> = {
  "/spending": Dashboard,
  "/spending/transactions": Transactions,
  "/review": Review,
  "/plan": Budget,
  "/plan/goals": Goals,
  "/wealth": Accounts,
  "/settings/categories": Categories,
  "/settings/rules": Rules,
  "/settings/connections": Connections,
};

const Frame = ({
  route,
  sidebar,
  children,
  top,
  refreshing = false,
}: {
  route: string;
  sidebar: ReactNode;
  children: ReactNode;
  top?: ReactNode;
  refreshing?: boolean;
}) => (
  <div className="shell">
    <button
      type="button"
      className="skip"
      onClick={() => document.querySelector<HTMLElement>("main")?.focus()}
    >
      Skip to content
    </button>
    {sidebar}
    <div className="content">
      <OfflineStrip />
      <main
        id="content"
        tabIndex={-1}
        className={refreshing ? "refreshing" : ""}
        data-route={route}
      >
        {top}
        {children}
      </main>
    </div>
    <LayerOverlays />
  </div>
);

const Shell = () => {
  const location = useLocation();
  const route = location.path;
  const { snapshot, demo, refreshing, today, netWorth, plaidItems, syncs } = useData();
  useRouteEffects(pageTitle(route));
  const Screen = SCREENS[route] ?? Dashboard;
  const core = roomFigures(coreSnapshot(snapshot), today);
  const line = monthEndLine(netWorthSeries(netWorth, snapshot.accounts, today), today);
  const figures = {
    ...core,
    review: { ...core.review, count: needsReviewCount(snapshot) },
    wealth: { ...core.wealth, line },
    month: shortMonth(today),
  };
  const stale = new Set(staleAccounts(snapshot.accounts, today).map((a) => a.institution));
  const broken = attentionCount(plaidItems, syncs, stale);
  const badges = useMemo(() => navBadges(coreSnapshot(snapshot), broken), [snapshot, broken]);
  return (
    <Frame
      route={route}
      refreshing={refreshing}
      sidebar={
        <>
          <Sidebar
            route={route}
            badges={badges}
            figures={figures}
            demo={demo}
            sync={<SyncPill />}
          />
          <TabBar route={route} figures={figures} />
        </>
      }
      top={<RoomHeader route={route} badges={badges} />}
    >
      <ErrorBoundary resetKey={`${location.path}?${location.params}`} title={pageTitle(route)}>
        <Screen />
      </ErrorBoundary>
    </Frame>
  );
};

const demoUrl = (): boolean => new URLSearchParams(window.location.search).has("demo");

const Waiting = () => {
  const route = useRoute();
  return (
    <Frame route={route} sidebar={<Sidebar route={route} demo={demoUrl()} />}>
      <Skeleton />
    </Frame>
  );
};

const Failure = ({ message, retry }: { message: string; retry: () => void }) => {
  const route = useRoute();
  useEffect(() => {
    document.title = "Can't load | Finances";
  }, []);
  return (
    <Frame route={route} sidebar={<Sidebar route={route} demo={demoUrl()} />}>
      <div className="empty" role="alert">
        <h2>Can't load</h2>
        <button type="button" className="btn primary" onClick={retry}>
          Retry
        </button>
        <details>
          <summary>Details</summary>
          <p className="muted small">{message}</p>
        </details>
      </div>
    </Frame>
  );
};

const RouteBoundary = ({ children }: { children: ReactNode }) => {
  const { path, params } = useLocation();
  return <ErrorBoundary resetKey={`${path}?${params}`}>{children}</ErrorBoundary>;
};

export const App = () => (
  <RouteBoundary>
    <LayersProvider>
      <DataProvider
        loading={<Waiting />}
        failed={(message, retry) => <Failure message={message} retry={retry} />}
      >
        <ToastProvider>
          <Shell />
        </ToastProvider>
      </DataProvider>
    </LayersProvider>
  </RouteBoundary>
);
