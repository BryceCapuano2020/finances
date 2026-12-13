export interface PlaidItem {
  itemId: string;
  institutionName: string;
  error: string | null;
  createdAt: string;
}

const ERROR_LABELS: Record<string, string> = {
  ITEM_LOGIN_REQUIRED: "Reconnect needed",
  INSTITUTION_DOWN: "Bank down",
};

export const itemState = (item: PlaidItem): { label: string; tone: "pos" | "neg" } =>
  item.error
    ? { label: ERROR_LABELS[item.error] ?? "Error", tone: "neg" }
    : { label: "Healthy", tone: "pos" };

export const fedLabel = (
  accounts: { name: string; closedOn?: string | undefined }[],
): { text: string; title: string } => {
  const closed = accounts.filter((a) => a.closedOn).length;
  const open = accounts.length - closed;
  const parts = [
    open > 0 ? `${open} ${open === 1 ? "account" : "accounts"}` : "",
    closed > 0 ? `${closed} closed` : "",
  ].filter(Boolean);
  return { text: parts.join(", "), title: accounts.map((a) => a.name).join(", ") };
};
