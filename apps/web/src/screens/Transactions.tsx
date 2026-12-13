import { formatDollars, isIsoMonth, type TransactionQuery } from "@finances/core";
import { useEffect, useMemo, useState } from "react";
import { ErrorText } from "../components/ErrorText.tsx";
import { useToast } from "../components/Toast.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useEditors } from "../hooks/useEditors.ts";
import { daySpent, spentOf } from "../lib/countedList.ts";
import { longDay, monthLabel } from "../lib/dates.ts";
import { signed } from "../lib/format.ts";
import { groupByDay } from "../lib/groupByDay.ts";
import { paramsToQuery, queryToParams } from "../lib/hashRoute.ts";
import { displayName } from "../lib/merchant.ts";
import { chargesBefore, paybackFor, paybackNet, transferIds } from "../lib/paybacks.ts";
import { needsReviewCount } from "../lib/reviewCount.ts";
import { filterTransactions, neighborId } from "../lib/transactionFilters.ts";
import { setParams, useLocation } from "../router.ts";
import { CategoryPicker } from "./transactions/CategoryPicker.tsx";
import { Filters } from "./transactions/Filters.tsx";
import { Panel } from "./transactions/Panel.tsx";
import { TxRow } from "./transactions/TxRow.tsx";
import { useTransactions } from "./transactions/useTransactions.ts";

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

const DaySpend = ({ cents }: { cents: number }) =>
  cents === 0 ? null : (
    <span className={`num ${cents < 0 ? "pos" : ""}`}>
      {cents < 0 ? signed(-cents, formatDollars) : formatDollars(cents)}
    </span>
  );

export const Transactions = () => {
  const { snapshot, savedFilters, today, allAccounts } = useData();
  const toast = useToast();
  const { categories, accounts } = snapshot;
  const tags = snapshot.tags ?? [];
  const links = snapshot.paybackLinks ?? [];
  const editors = useEditors();
  const { params } = useLocation();
  const key = params.toString();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the query follows the URL text
  const query = useMemo(() => paramsToQuery(params), [key]);
  const openId = params.get("tx");
  const countedParam = params.get("counted");
  const countedMonth = countedParam && isIsoMonth(countedParam) ? countedParam : null;
  const setQuery = (next: TransactionQuery) => {
    const sameButText =
      JSON.stringify({ ...next, text: undefined }) ===
      JSON.stringify({ ...query, text: undefined });
    const p = queryToParams(next);
    if (openId) p.set("tx", openId);
    setParams(p, sameButText ? "replace" : "push");
  };
  const setOpenId = (id: string | null) => {
    const p = new URLSearchParams(params);
    if (id) p.set("tx", id);
    else p.delete("tx");
    setParams(p, id && !openId ? "push" : "replace");
  };
  const { transactions, done, loading, error, loadMore, patch, setTags } = useTransactions(
    query,
    countedMonth,
  );
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const names = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const byId = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  const tagNames = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);
  const transfers = useMemo(() => transferIds(snapshot.transferPairs), [snapshot.transferPairs]);
  const filtered = useMemo(
    () => filterTransactions(transactions, query, categories),
    [transactions, query, categories],
  );
  const groups = useMemo(() => groupByDay(filtered), [filtered]);
  const daySpend = useMemo(
    () =>
      daySpent(
        snapshot,
        groups.map((g) => g.date),
      ),
    [snapshot, groups],
  );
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

  const openedId = opened?.id;
  useEffect(() => {
    if (!openedId) return;
    setCursorId(openedId);
    document.querySelector(`[data-tx-id="${openedId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [openedId]);

  useEffect(() => {
    if (openId && !openedId && done && !loading) {
      toast.show("Transaction not found");
      setOpenId(null);
    }
  });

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
      if (e.key === "j" || e.key === "k") {
        const next = neighborId(ids, openId ?? cursorId, e.key === "j" ? 1 : -1);
        setCursorId(next);
        if (openId && next) setOpenId(next);
        setPickerId(null);
        document.querySelector(`[data-tx-id="${next}"]`)?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "r" && id) {
        const row = byId.get(id);
        toggleReviewed(id, true);
        if (row && !row.reviewed)
          toast.show(`Reviewed ${displayName(row, allAccounts)}`, {
            label: "Undo",
            run: () => toggleReviewed(id, false),
            focus: `[data-tx-id="${id}"] .check-btn`,
          });
      } else if (e.key === "c" && cursorId) {
        e.preventDefault();
        setPickerId(cursorId);
      } else if (
        e.key === "Enter" &&
        cursorId &&
        (e.target === document.body || e.target instanceof HTMLHeadingElement)
      ) {
        setOpenId(cursorId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <PageHead title="Transactions">
        {needsReviewCount(snapshot) > 0 ? (
          <span className="muted small">{needsReviewCount(snapshot)} to review</span>
        ) : null}
      </PageHead>
      {countedMonth ? (
        <div className="hero-fig">
          <div className="label">Spent in {monthLabel(countedMonth)}</div>
          <div className="num value">{formatDollars(spentOf(filtered))}</div>
        </div>
      ) : null}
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
                <DaySpend cents={daySpend.get(g.date) ?? 0} />
              </h3>
              {g.items.map((t) => {
                return (
                  <TxRow
                    key={t.id}
                    tx={t}
                    category={t.categoryId ? names.get(t.categoryId) : undefined}
                    tags={(t.tagIds ?? []).map((id) => tagNames.get(id) ?? id)}
                    net={paybackNet(t, links, byId)}
                    isTransfer={transfers.has(t.id)}
                    selected={t.id === cursorId}
                    onSelect={() => {
                      setCursorId(t.id);
                      setOpenId(t.id);
                    }}
                    onToggleReviewed={() => toggleReviewed(t.id, !t.reviewed)}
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
            charges={
              opened.amountCents > 0
                ? chargesBefore(snapshot.transactions, opened).filter(
                    (c) => names.get(c.categoryId ?? "")?.kind !== "income",
                  )
                : []
            }
            paybackChargeId={paybackFor(opened, links)?.chargeId ?? ""}
            onSetPayback={(chargeId) => editors.setPayback(opened.id, chargeId)}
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
