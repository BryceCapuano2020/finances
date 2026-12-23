import { type RowTitle, rowTitle, type Snapshot, type Transaction } from "@finances/core";

export type Tone = "in" | "over" | "muted" | "caution" | "accent" | null;

export const toneName = (tone: string): Tone =>
  tone === "pos" ? "in" : tone === "muted" ? "muted" : null;

export const inTone = (isMoneyIn: boolean): Tone => (isMoneyIn ? "in" : null);

export interface Text {
  text: string;
  tone: Tone;
}

export const titles = (accounts: Snapshot["accounts"]) => {
  const institutions = new Map(accounts.map((a) => [a.id, a.institution]));
  return (tx: Transaction): RowTitle => rowTitle(tx, institutions.get(tx.accountId));
};
