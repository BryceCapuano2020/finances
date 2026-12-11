import { formatCents } from "@finances/core";
import { useEffect, useMemo, useState } from "react";
import { ErrorText } from "../components/ErrorText.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { longDay } from "../lib/dates.ts";
import { groupByDay, reviewCount } from "../lib/groupByDay.ts";
import { filterTransactions, neighborId } from "../lib/transactionFilters.ts";
import { Filters } from "./transactions/Filters.tsx";
import { Panel } from "./transactions/Panel.tsx";
import { TxRow } from "./transactions/TxRow.tsx";
import { useTransactions } from "./transactions/useTransactions.ts";

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

export const Transactions = () => {
  const { snapshot, today } = useData();
  const { categories, accounts } = snapshot;
  const { transactions, done, loading, error, loadMore, patch } = useTransactions();
  const [filters, setFilters] = useState({
    query: "",
    accountId: "",
    categoryId: "",
    onlyReview: false,
  });
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const names = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const filtered = useMemo(
    () => filterTransactions(transactions, filters, categories),
    [transactions, filters, categories],
  );
  const groups = useMemo(() => groupByDay(filtered), [filtered]);
  const opened = transactions.find((t) => t.id === openId);

  const toggleReviewed = (id: string, reviewed: boolean) =>
    patch(id, { reviewed }).then(
      () => setActionError(""),
      () => setActionError("Could not update that transaction."),
    );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (openId) setOpenId(null);
        else setCursorId(null);
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const ids = groups.flatMap((g) => g.items.map((t) => t.id));
      if (e.key === "j" || e.key === "k") {
        const next = neighborId(ids, cursorId, e.key === "j" ? 1 : -1);
        setCursorId(next);
        document.querySelector(`[data-tx-id="${next}"]`)?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "r") {
        const id = openId ?? cursorId;
        if (id) toggleReviewed(id, true);
      } else if (e.key === "Enter" && cursorId && e.target === document.body) {
        setOpenId(cursorId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <PageHead title="Transactions">
        <span className="muted small">{reviewCount(transactions)} need review</span>
        <span className="muted small">j and k move, r reviews, Enter opens, Esc closes</span>
      </PageHead>
      <Filters
        filters={filters}
        accounts={accounts}
        categories={categories}
        onChange={setFilters}
      />
      <ErrorText message={error || actionError} />
      <div className={opened ? "with-panel" : ""}>
        <div className="card">
          {groups.length === 0 && !loading ? (
            <p className="muted pad">No transactions match.</p>
          ) : null}
          {groups.map((g) => (
            <section key={g.date} aria-label={g.date}>
              <h3 className="day-head">
                <span>{g.date === today ? "Today" : longDay(g.date)}</span>
                <span className="num">{formatCents(g.totalCents)}</span>
              </h3>
              {g.items.map((t) => (
                <TxRow
                  key={t.id}
                  tx={t}
                  category={t.categoryId ? names.get(t.categoryId) : undefined}
                  selected={t.id === cursorId}
                  onSelect={() => {
                    setCursorId(t.id);
                    setOpenId(t.id);
                  }}
                  onToggleReviewed={() => toggleReviewed(t.id, !t.reviewed)}
                />
              ))}
            </section>
          ))}
          {!done ? (
            <div className="pad">
              <button type="button" className="btn ghost" disabled={loading} onClick={loadMore}>
                {loading ? "Loading" : "Load older transactions"}
              </button>
            </div>
          ) : null}
        </div>
        {opened ? (
          <Panel
            key={opened.id}
            tx={opened}
            categories={categories}
            onSave={(change) => patch(opened.id, change)}
            onClose={() => setOpenId(null)}
          />
        ) : null}
      </div>
    </>
  );
};
