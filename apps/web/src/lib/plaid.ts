export interface PlaidItem {
  id: string;
  institutionName: string;
  status: "ok" | "login_required" | "error";
  error?: string;
}

export const itemState = (
  item: PlaidItem,
): { label: string; tone: "pos" | "neg"; reconnect: boolean } => {
  if (item.status === "ok") return { label: "Healthy", tone: "pos", reconnect: false };
  if (item.status === "login_required")
    return { label: "Login required", tone: "neg", reconnect: true };
  return { label: item.error ?? "Sync failed", tone: "neg", reconnect: false };
};
