import { Hero } from "./dashboard/Hero.tsx";
import { NetWorthSection } from "./dashboard/NetWorthSection.tsx";
import { RecentTransactions } from "./dashboard/RecentTransactions.tsx";

export const Dashboard = () => (
  <div className="dash">
    <Hero />
    <RecentTransactions />
    <NetWorthSection />
  </div>
);
