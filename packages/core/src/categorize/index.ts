import type { Rule, Snapshot, Transaction } from "../domain.ts";

export const matchesRule = (_rule: Rule, _transaction: Transaction): boolean => false;

export const categorize = (_snapshot: Snapshot): Transaction[] => [];
