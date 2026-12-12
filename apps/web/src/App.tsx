import { Nav } from "./components/Nav.tsx";
import { ToastProvider } from "./components/Toast.tsx";
import { DataProvider, useData } from "./data.tsx";
import { useRoute } from "./router.ts";
import { Accounts } from "./screens/Accounts.tsx";
import { Budget } from "./screens/Budget.tsx";
import { CashFlowScreen } from "./screens/CashFlowScreen.tsx";
import { Categories } from "./screens/Categories.tsx";
import { Connections } from "./screens/Connections.tsx";
import { Dashboard } from "./screens/Dashboard.tsx";
import { Goals } from "./screens/Goals.tsx";
import { Insights } from "./screens/Insights.tsx";
import { Recurring } from "./screens/Recurring.tsx";
import { Rules } from "./screens/Rules.tsx";
import { Transactions } from "./screens/Transactions.tsx";

const SCREENS: Record<string, () => React.JSX.Element> = {
  "/": Dashboard,
  "/accounts": Accounts,
  "/transactions": Transactions,
  "/cash-flow": CashFlowScreen,
  "/budget": Budget,
  "/recurring": Recurring,
  "/categories": Categories,
  "/rules": Rules,
  "/goals": Goals,
  "/insights": Insights,
  "/connections": Connections,
};

const Shell = () => {
  const route = useRoute();
  const { demo, refreshing } = useData();
  const Screen = SCREENS[route] ?? Dashboard;
  return (
    <div className="shell">
      <Nav route={route} />
      <main className={refreshing ? "refreshing" : ""}>
        {demo ? <p className="demo-banner">Demo data.</p> : null}
        <Screen />
      </main>
    </div>
  );
};

export const App = () => (
  <DataProvider>
    <ToastProvider>
      <Shell />
    </ToastProvider>
  </DataProvider>
);
