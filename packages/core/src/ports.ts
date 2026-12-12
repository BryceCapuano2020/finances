import type {
  Account,
  BudgetLine,
  Category,
  Cents,
  DatedBalance,
  Goal,
  Holding,
  Insight,
  IsoDate,
  IsoMonth,
  IsoTimestamp,
  NetWorthPoint,
  PaybackLink,
  RecurringStream,
  Rule,
  Snapshot,
  SourceName,
  SyncResult,
  Transaction,
  TransferPair,
} from "./domain.ts";

export interface LedgerWriter {
  upsertAccounts(accounts: Account[]): Promise<void>;
  upsertCategories(categories: Category[]): Promise<void>;
  upsertTransactions(transactions: Transaction[]): Promise<void>;
  removeTransactions(ids: string[]): Promise<void>;
  replaceBudget(month: IsoMonth, lines: BudgetLine[]): Promise<void>;
  replaceRecurring(source: SourceName, streams: RecurringStream[]): Promise<void>;
  replaceGoals(source: SourceName, goals: Goal[]): Promise<void>;
  replaceRules(source: SourceName, rules: Rule[]): Promise<void>;
  replaceHoldings(accountId: string, holdings: Holding[]): Promise<void>;
  replaceNetWorth(source: SourceName, points: NetWorthPoint[]): Promise<void>;
  recordBalances(balances: DatedBalance[]): Promise<void>;
  closeAccounts(ids: string[], on: IsoDate): Promise<void>;
  removeAccounts(ids: string[]): Promise<void>;
  carryOverrides(moves: { from: string; to: string }[]): Promise<void>;
  replaceAutoTransferPairs(pairs: TransferPair[]): Promise<void>;
  replacePaybackSuggestions(links: PaybackLink[]): Promise<void>;
}

export interface LedgerReader {
  snapshot(from: IsoDate, to: IsoDate): Promise<Snapshot>;
  netWorth(from: IsoDate, to: IsoDate): Promise<NetWorthPoint[]>;
  recurringMarks(): Promise<{ confirmed: string[]; rejected: string[] }>;
  transactions(query: {
    from: IsoDate;
    to: IsoDate;
    accountId?: string;
    limit: number;
  }): Promise<Transaction[]>;
}

export interface LedgerStore extends LedgerWriter, LedgerReader {
  recordSync(result: SyncResult): Promise<void>;
  lastSync(source: SourceName): Promise<SyncResult | null>;
  saveInsights(insights: Insight[]): Promise<void>;
  insights(): Promise<Insight[]>;
}

export interface Source {
  name: SourceName;
  sync(writer: LedgerWriter, since: IsoDate): Promise<Omit<SyncResult, "startedAt" | "finishedAt">>;
}
