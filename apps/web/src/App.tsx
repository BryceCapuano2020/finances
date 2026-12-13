import { roomFigures } from "@finances/core";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { CommandPalette } from "./components/CommandPalette.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { OfflineStrip } from "./components/OfflineStrip.tsx";
import { ShortcutSheet } from "./components/ShortcutSheet.tsx";
import { Shortcuts } from "./components/Shortcuts.tsx";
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
import { netWorthSeries } from "./lib/networth.ts";
import { needsReviewCount } from "./lib/reviewCount.ts";
import { monthEndLine } from "./lib/wealthLine.ts";
import { useLocation, useRoute, useRouteEffects } from "./router.ts";
import { Accounts } from "./screens/Accounts.tsx";
import { Budget } from "./screens/Budget.tsx";
import { CashFlowScreen } from "./screens/CashFlowScreen.tsx";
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
  "/plan/cash-flow": CashFlowScreen,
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
      onClick={() => document.querySelector<HTMLElement>("main h1")?.focus()}
    >
      Skip to content
    </button>
    {sidebar}
    <div className="content">
      <OfflineStrip />
      <main id="content" className={refreshing ? "refreshing" : ""} data-route={route}>
        {top}
        {children}
      </main>
    </div>
  </div>
);

const Shell = () => {
  const route = useRoute();
  const { snapshot, demo, refreshing, today, netWorth } = useData();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const openPalette = useCallback(() => setPalette(true), []);
  const openHelp = useCallback(() => setHelp((v) => !v), []);
  useRouteEffects(pageTitle(route));
  const Screen = SCREENS[route] ?? Dashboard;
  const core = roomFigures(coreSnapshot(snapshot), today);
  const line = monthEndLine(netWorthSeries(netWorth, snapshot.accounts, today), today);
  const figures = {
    ...core,
    review: { ...core.review, count: needsReviewCount(snapshot) },
    wealth: { ...core.wealth, line },
  };
  const badges = useMemo(() => navBadges(coreSnapshot(snapshot)), [snapshot]);
  return (
    <>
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
              onSearch={openPalette}
            />
            <TabBar route={route} figures={figures} />
          </>
        }
        top={<RoomHeader route={route} badges={badges} />}
      >
        <Screen />
      </Frame>
      <Shortcuts onPalette={openPalette} onHelp={openHelp} />
      {palette ? <CommandPalette onClose={() => setPalette(false)} /> : null}
      {help ? <ShortcutSheet onClose={() => setHelp(false)} /> : null}
    </>
  );
};

const Waiting = () => {
  const route = useRoute();
  return (
    <Frame route={route} sidebar={<Sidebar route={route} demo={false} onSearch={() => {}} />}>
      <Skeleton />
    </Frame>
  );
};

const Failure = ({ message, retry }: { message: string; retry: () => void }) => {
  const route = useRoute();
  return (
    <Frame route={route} sidebar={<Sidebar route={route} demo={false} onSearch={() => {}} />}>
      <div className="empty" role="alert">
        <h2>Can't reach your data</h2>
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
    <DataProvider
      loading={<Waiting />}
      failed={(message, retry) => <Failure message={message} retry={retry} />}
    >
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </DataProvider>
  </RouteBoundary>
);
