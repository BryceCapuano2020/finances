import type { Category, Transaction } from "@finances/core";
import { formatCents } from "@finances/core";
import { useMemo, useState } from "react";
import { ApiError } from "../api.ts";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { longDay } from "../lib/dates.ts";
import { groupByDay, reviewCount } from "../lib/groupByDay.ts";
import { rowTone } from "../lib/tone.ts";
import { buildPatch } from "../lib/transactionPatch.ts";
import { RuleOffer } from "./transactions/RuleOffer.tsx";

const Check = ({ on }: { on: boolean }) => (
  <svg
    className={`check ${on ? "on" : ""}`}
    viewBox="0 0 16 16"
    width="16"
    height="16"
    role="img"
    aria-label={on ? "Reviewed" : "Needs review"}
  >
    <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
    {on ? (
      <path d="M4.6 8.3l2.3 2.3 4.5-4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
    ) : null}
  </svg>
);

const Panel = ({
  tx,
  categories,
  onClose,
}: {
  tx: Transaction;
  categories: Category[];
  onClose(): void;
}) => {
  const { patchTransaction } = useData();
  const [categoryId, setCategoryId] = useState(tx.categoryId ?? "");
  const [notes, setNotes] = useState(tx.notes);
  const [reviewed, setReviewed] = useState(tx.reviewed);
  const [error, setError] = useState("");
  const groups = [...new Set(categories.map((c) => c.group))];
  const save = async () => {
    try {
      const patch = buildPatch(
        { categoryId: tx.categoryId, notes: tx.notes, reviewed: tx.reviewed },
        { categoryId, notes, reviewed },
      );
      if (Object.keys(patch).length > 0) await patchTransaction(tx.id, patch);
      onClose();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? "This transaction no longer exists."
          : "Could not save. Try again.",
      );
    }
  };
  return (
    <aside className="panel" aria-label="Transaction details">
      <div className="row-between">
        <h2>{tx.merchant}</h2>
        <button type="button" className="btn ghost" aria-label="Close details" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="num panel-amount">{formatCents(tx.amountCents)}</div>
      <div className="muted small">
        {tx.date} {tx.pending ? "Pending" : ""}
      </div>
      <div className="muted small">{tx.rawDescription}</div>
      <label className="field">
        Category
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Uncategorized</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {categories
                .filter((c) => c.group === g && !c.disabled)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      {categoryId ? (
        <RuleOffer
          tx={tx}
          categoryId={categoryId}
          categoryName={categories.find((c) => c.id === categoryId)?.name ?? ""}
        />
      ) : null}
      <label className="field">
        Notes
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <label className="check-row">
        <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />{" "}
        Reviewed
      </label>
      {error ? (
        <p className="neg small" role="alert">
          {error}
        </p>
      ) : null}
      <button type="button" className="btn primary" onClick={save}>
        Save
      </button>
    </aside>
  );
};

export const Transactions = () => {
  const { snapshot, today } = useData();
  const { transactions, categories } = snapshot;
  const [query, setQuery] = useState("");
  const [onlyReview, setOnlyReview] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const names = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter(
      (t) =>
        (!onlyReview || !t.reviewed) &&
        (!q ||
          `${t.merchant} ${t.notes} ${names.get(t.categoryId ?? "")?.name ?? ""}`
            .toLowerCase()
            .includes(q)),
    );
  }, [transactions, query, onlyReview, names]);
  const groups = useMemo(() => groupByDay(filtered).slice(0, 60), [filtered]);
  const selected = transactions.find((t) => t.id === selectedId);
  const review = reviewCount(transactions);

  return (
    <>
      <PageHead title="Transactions">
        <span className="muted small">{review} need review</span>
        <button
          type="button"
          className="btn ghost"
          aria-pressed={onlyReview}
          onClick={() => setOnlyReview(!onlyReview)}
        >
          {onlyReview ? "Show all" : "Needs review"}
        </button>
      </PageHead>
      <label className="field search">
        Search
        <input
          type="search"
          value={query}
          placeholder="Merchant, category or note"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className={selected ? "with-panel" : ""}>
        <div className="card">
          {groups.length === 0 ? <p className="muted pad">No transactions match.</p> : null}
          {groups.map((g) => (
            <section key={g.date} aria-label={g.date}>
              <h3 className="day-head">
                <span>{g.date === today ? "Today" : longDay(g.date)}</span>
                <span className="num">{formatCents(g.totalCents)}</span>
              </h3>
              {g.items.map((t) => {
                const c = t.categoryId ? names.get(t.categoryId) : undefined;
                return (
                  <button
                    type="button"
                    key={t.id}
                    className={`tx-row ${t.id === selectedId ? "sel" : ""}`}
                    onClick={() => setSelectedId(t.id)}
                  >
                    <Check on={t.reviewed} />
                    <span className="merchant">{t.merchant}</span>
                    <span className={c ? "muted" : "caution"}>{c?.name ?? "Uncategorized"}</span>
                    <span className={`num r ${rowTone(c)}`}>{formatCents(t.amountCents)}</span>
                  </button>
                );
              })}
            </section>
          ))}
        </div>
        {selected ? (
          <Panel
            key={selected.id}
            tx={selected}
            categories={categories}
            onClose={() => setSelectedId(null)}
          />
        ) : null}
      </div>
    </>
  );
};
