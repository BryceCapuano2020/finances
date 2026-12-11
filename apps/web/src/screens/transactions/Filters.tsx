import type { Account, Category } from "@finances/core";
import { NO_CATEGORY, type TransactionFilters } from "../../lib/transactionFilters.ts";

export const Filters = ({
  filters,
  accounts,
  categories,
  onChange,
}: {
  filters: TransactionFilters;
  accounts: Account[];
  categories: Category[];
  onChange: (next: TransactionFilters) => void;
}) => {
  const set = <K extends keyof TransactionFilters>(key: K, value: TransactionFilters[K]) =>
    onChange({ ...filters, [key]: value });
  return (
    <div className="filters">
      <label className="field search">
        Search
        <input
          type="search"
          value={filters.query}
          placeholder="Merchant, note, category or amount"
          onChange={(e) => set("query", e.target.value)}
        />
      </label>
      <label className="field">
        Account
        <select value={filters.accountId} onChange={(e) => set("accountId", e.target.value)}>
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Category
        <select value={filters.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
          <option value="">All categories</option>
          <option value={NO_CATEGORY}>Uncategorized</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn ghost"
        aria-pressed={filters.onlyReview}
        onClick={() => set("onlyReview", !filters.onlyReview)}
      >
        Needs review
      </button>
    </div>
  );
};
