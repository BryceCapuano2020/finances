import { formatCents, type TransactionQuery } from "@finances/core";
import { useEffect, useMemo, useState } from "react";
import { ErrorText } from "../components/ErrorText.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useEditors } from "../hooks/useEditors.ts";
import { longDay } from "../lib/dates.ts";
import { groupByDay, reviewCount } from "../lib/groupByDay.ts";
import { paybackNet, suggestions, transferIds } from "../lib/paybacks.ts";
import { filterTransactions, neighborId } from "../lib/transactionFilters.ts";
import { CategoryPicker } from "./transactions/CategoryPicker.tsx";
import { Filters } from "./transactions/Filters.tsx";
import { Panel } from "./transactions/Panel.tsx";
import { TxRow } from "./transactions/TxRow.tsx";
import { useTransactions } from "./transactions/useTransactions.ts";

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

export const Transactions = () => {
  const { snapshot, savedFilters, today } = useData();
  const { categories, accounts } = snapshot;
  const tags = snapshot.tags ?? [];
  const links = snapshot.paybackLinks ?? [];
  const editors = useEditors();
  const [query, setQuery] = useState<TransactionQuery>({});
  const { transactions, done, loading, error, loadMore, patch, setTags } = useTransactions(query);
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const names = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const byId = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  const tagNames = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);
  const transfers = useMemo(() => transferIds(snapshot.transferPairs), [snapshot.transferPairs]);
  const suggested = useMemo(
    () => new Map(suggestions(links, byId).map((s) => [s.paybackId, s])),
    [links, byId],
  );
  const filtered = useMemo(
    () => filterTransactions(transactions, query, categories),
    [transactions, query, categories],
  );
  const groups = useMemo(() => groupByDay(filtered), [filtered]);
  const opened = transactions.find((t) => t.id === openId);

  const attempt = (work: Promise<unknown>) =>
    work.then(
      () => setActionError(""),
      () => setActionError("That did not save. Try again."),
    );
  const toggleReviewed = (id: string, reviewed: boolean) => attempt(patch(id, { reviewed }));
  const applyCategory = (id: string, categoryId: string) => {
    setPickerId(null);
    return attempt(patch(id, { categoryId, reviewed: true }));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pickerId) setPickerId(null);
        else if (openId) setOpenId(null);
        else setCursorId(null);
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const ids = groups.flatMap((g) => g.items.map((t) => t.id));
      const id = openId ?? cursorId;
      const suggestion = id ? suggested.get(id) : undefined;
      if (e.key === "j" || e.key === "k") {
        const next = neighborId(ids, cursorId, e.key === "j" ? 1 : -1);
        setCursorId(next);
        setPickerId(null);
        document.querySelector(`[data-tx-id="${next}"]`)?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "r" && id) {
        toggleReviewed(id, true);
      } else if (e.key === "c" && cursorId) {
        e.preventDefault();
        setPickerId(cursorId);
      } else if (e.key === "l" && suggestion) {
        attempt(editors.confirmPayback(suggestion.link.id));
      } else if (e.key === "x" && suggestion) {
        attempt(editors.dismissPayback(suggestion.link.id));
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
        <span className="muted small">
          j and k move, r reviews, c picks a category, Enter opens, Esc closes
        </span>
      </PageHead>
      <Filters
        query={query}
        accounts={accounts}
        categories={categories}
        tags={tags}
        savedFilters={savedFilters}
        onChange={setQuery}
        onSave={(name) => attempt(editors.saveFilter(name, query))}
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
              {g.items.map((t) => {
                const suggestion = suggested.get(t.id);
                return (
                  <TxRow
                    key={t.id}
                    tx={t}
                    category={t.categoryId ? names.get(t.categoryId) : undefined}
                    tags={(t.tagIds ?? []).map((id) => tagNames.get(id) ?? id)}
                    net={paybackNet(t, links, byId)}
                    isTransfer={transfers.has(t.id)}
                    suggestion={suggestion}
                    selected={t.id === cursorId}
                    onSelect={() => {
                      setCursorId(t.id);
                      setOpenId(t.id);
                    }}
                    onToggleReviewed={() => toggleReviewed(t.id, !t.reviewed)}
                    onConfirm={() =>
                      suggestion && attempt(editors.confirmPayback(suggestion.link.id))
                    }
                    onDismiss={() =>
                      suggestion && attempt(editors.dismissPayback(suggestion.link.id))
                    }
                  >
                    {pickerId === t.id ? (
                      <CategoryPicker
                        categories={categories}
                        onPick={(c) => applyCategory(t.id, c.id)}
                        onClose={() => setPickerId(null)}
                      />
                    ) : null}
                  </TxRow>
                );
              })}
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
            tags={tags}
            net={paybackNet(opened, links, byId)}
            onSetTags={(ids) => setTags(opened.id, ids)}
            onCreateTag={editors.createTag}
            onSave={(change) => patch(opened.id, change)}
            onClose={() => setOpenId(null)}
          />
        ) : null}
      </div>
    </>
  );
};
