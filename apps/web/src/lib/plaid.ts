export interface PlaidItem {
  itemId: string;
  institutionName: string;
  error: string | null;
  createdAt: string;
}

export const itemState = (item: PlaidItem): { label: string; tone: "pos" | "neg" } =>
  item.error ? { label: item.error, tone: "neg" } : { label: "Healthy", tone: "pos" };
