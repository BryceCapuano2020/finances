export interface WaitingItem {
  itemId: string;
  status: string;
  historyReady: boolean;
  createdAt: string;
}

export type WaitingButton = "Review" | "Finish linking";

const buttonFor = (item: WaitingItem): WaitingButton | null =>
  item.status === "linking"
    ? "Finish linking"
    : item.status === "preview" && item.historyReady
      ? "Review"
      : null;

export const waitingBanks = <T extends WaitingItem>(
  items: T[],
): (T & { button: WaitingButton })[] =>
  items
    .flatMap((item) => {
      const button = buttonFor(item);
      return button ? [{ ...item, button }] : [];
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
