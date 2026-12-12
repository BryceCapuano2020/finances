export type DashboardView = "spending" | "networth" | "cashflow";

export const VIEWS: { value: DashboardView; label: string }[] = [
  { value: "spending", label: "Spending" },
  { value: "cashflow", label: "Cash flow" },
];

export const parseView = (param: string | null): DashboardView =>
  param === "networth" ? "networth" : (VIEWS.find((v) => v.value === param)?.value ?? "spending");
