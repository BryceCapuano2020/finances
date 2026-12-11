import type {
  Account,
  BudgetLine,
  Category,
  Cents,
  Goal,
  Holding,
  Insight,
  IsoDate,
  IsoMonth,
  IsoTimestamp,
  NetWorthPoint,
  PaperRun,
  RecurringStream,
  Rule,
  Snapshot,
  SourceName,
  SyncResult,
  Transaction,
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
}

export interface LedgerReader {
  snapshot(from: IsoDate, to: IsoDate): Promise<Snapshot>;
  netWorth(from: IsoDate, to: IsoDate): Promise<NetWorthPoint[]>;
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

export interface BaselineStore {
  saveRun(run: PaperRun): Promise<void>;
  runs(limit: number): Promise<PaperRun[]>;
}

export interface SpendEntry {
  at: IsoTimestamp;
  feature: string;
  model: string;
  costCents: Cents;
}

export interface SpendLedger {
  record(entry: SpendEntry): Promise<void>;
  monthTotal(month: IsoMonth): Promise<Cents>;
}
