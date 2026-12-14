import type { Cents, IsoDate } from "../domain.ts";

export interface StatementTransaction {
  date: IsoDate;
  amountCents: Cents;
  description: string;
}

export interface Statement {
  accountId: string;
  start: IsoDate;
  end: IsoDate;
  openingCents: Cents;
  closingCents: Cents;
  transactions: StatementTransaction[];
}

export type TieOutHint = {
  kind: "duplicate-row" | "flipped-sign";
  description: string;
};

export interface TieOutResult {
  ties: boolean;
  differenceCents: Cents;
  hints: TieOutHint[];
}
