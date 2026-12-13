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
