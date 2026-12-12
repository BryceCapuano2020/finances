import {
  ArrowLeftRight,
  Inbox,
  Landmark,
  LayoutDashboard,
  type LucideIcon,
  PiggyBank,
  Plug,
  Tags,
  Target,
  TrendingUp,
  Workflow,
} from "lucide-react";

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_GROUPS: { name: string; items: NavItem[] }[] = [
  {
    name: "Overview",
    items: [
      { path: "/", label: "Dashboard", icon: LayoutDashboard },
      { path: "/accounts", label: "Accounts", icon: Landmark },
      { path: "/transactions", label: "Transactions", icon: ArrowLeftRight },
      { path: "/review", label: "Review", icon: Inbox },
      { path: "/cash-flow", label: "Cash flow", icon: TrendingUp },
      { path: "/budget", label: "Budget", icon: PiggyBank },
      { path: "/goals", label: "Goals", icon: Target },
    ],
  },
  {
    name: "Setup",
    items: [
      { path: "/categories", label: "Categories", icon: Tags },
      { path: "/rules", label: "Rules", icon: Workflow },
    ],
  },
];

export const SYSTEM_ITEM: NavItem = { path: "/connections", label: "Connections", icon: Plug };
