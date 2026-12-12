export type DashboardView = "spending" | "networth" | "cashflow";

export const VIEWS: { value: DashboardView; label: string }[] = [
  { value: "spending", label: "Spending" },
  { value: "networth", label: "Net worth" },
  { value: "cashflow", label: "Cash flow" },
];

export const parseView = (param: string | null): DashboardView =>
  VIEWS.find((v) => v.value === param)?.value ?? "spending";
