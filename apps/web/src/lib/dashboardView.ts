export type DashboardView = "spending" | "cashflow";

export const VIEWS: { value: DashboardView; label: string }[] = [
  { value: "spending", label: "Spending" },
  { value: "cashflow", label: "Cash flow" },
];

export const parseView = (param: string | null): DashboardView =>
  VIEWS.find((v) => v.value === param)?.value ?? "spending";
