import { waitingBanks } from "@finances/core";
import { type ReactNode, useEffect } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { LayerOverlays, LayersProvider } from "./components/Layers.tsx";
import { OfflineStrip } from "./components/OfflineStrip.tsx";
import { RouteStage } from "./components/RouteStage.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { Skeleton } from "./components/Skeleton.tsx";
import { RoomHeader } from "./components/SubNav.tsx";
import { SyncPill } from "./components/SyncPill.tsx";
import { TabBar } from "./components/TabBar.tsx";
import { ToastProvider } from "./components/Toast.tsx";
import { DataProvider, useData } from "./data.tsx";
import { useFocusParam } from "./hooks/useFocusParam.ts";
import { objectOfPath, pageTitle } from "./lib/hashRoute.ts";
import { objectName } from "./lib/objectName.ts";
import { needsReviewCount } from "./lib/reviewCount.ts";
import { useLocation, useRoute, useRouteEffects } from "./router.ts";
import { Accounts } from "./screens/Accounts.tsx";
import { Activity } from "./screens/Activity.tsx";
import { Agents } from "./screens/Agents.tsx";
import { Budget } from "./screens/Budget.tsx";
import { Categories } from "./screens/Categories.tsx";
import { Connections } from "./screens/Connections.tsx";
import { LinkReview } from "./screens/connections/LinkReview.tsx";
import { Dashboard } from "./screens/Dashboard.tsx";
import { Display } from "./screens/Display.tsx";
import { ObjectPage, ObjectPanel } from "./screens/objects/ObjectView.tsx";
import { Rules } from "./screens/Rules.tsx";
import { Review } from "./screens/review/Review.tsx";
import { Transactions } from "./screens/Transactions.tsx";

const SCREENS: Record<string, () => React.JSX.Element> = {
  "/spending": Dashboard,
  "/spending/transactions": Transactions,
  "/review": Review,
  "/budget": Budget,
  "/wealth": Accounts,
  "/settings/categories": Categories,
  "/settings/rules": Rules,
  "/settings/connections": Connections,
  "/settings/connections/review": LinkReview,
  "/settings/activity": Activity,
  "/settings/display": Display,
  "/settings/agents": Agents,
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
  const { snapshot, demo, refreshing, allAccounts, plaidItems } = useData();
  const object = objectOfPath(route);
  const title = pageTitle(route, objectName(object, { ...snapshot, accounts: allAccounts }));
  useRouteEffects(title);
  useFocusParam();
  const Screen = object ? ObjectPage : (SCREENS[route] ?? Dashboard);
  const reviewWaiting = needsReviewCount(snapshot) > 0 || waitingBanks(plaidItems).length > 0;
  return (
    <Frame
      route={route}
      refreshing={refreshing}
      sidebar={
        <>
          <Sidebar route={route} reviewWaiting={reviewWaiting} demo={demo} sync={<SyncPill />} />
          <TabBar route={route} reviewWaiting={reviewWaiting} />
        </>
      }
      top={<RoomHeader route={route} />}
    >
      <RouteStage routeKey={route}>
        <ErrorBoundary resetKey={`${location.path}?${location.params}`} title={title}>
          <Screen />
          <ObjectPanel />
        </ErrorBoundary>
      </RouteStage>
    </Frame>
  );
};

const demoUrl = (): boolean => new URLSearchParams(window.location.search).has("demo");

const Waiting = () => {
  const route = useRoute();
  return (
    <Frame
      route={route}
      sidebar={
        <>
          <Sidebar route={route} demo={demoUrl()} />
          <TabBar route={route} reviewWaiting={false} />
        </>
      }
      top={<RoomHeader route={route} />}
    >
      <Skeleton />
    </Frame>
  );
};

const Failure = ({ message, retry }: { message: string; retry: () => void }) => {
  const route = useRoute();
  useEffect(() => {
    document.title = "Can't load | Ingot";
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
