export const ERASE_PHRASE = "DELETE";

export const confirmsErase = (typed: unknown): boolean => typed === ERASE_PHRASE;

export interface ErasedRows {
  transactions: number;
  accounts: number;
  banks: number;
  connections: { revokedAt: string | null }[];
}

export interface DeletionFigure {
  label: "Transactions" | "Accounts" | "Banks" | "Agents";
  count: number;
}

export const deletionSummary = (rows: ErasedRows): DeletionFigure[] => [
  { label: "Transactions", count: rows.transactions },
  { label: "Accounts", count: rows.accounts },
  { label: "Banks", count: rows.banks },
  { label: "Agents", count: rows.connections.filter((c) => !c.revokedAt).length },
];
