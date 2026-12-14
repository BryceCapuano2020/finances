import { type Category, isIsoMonth, reviewQueue, type TransactionQuery } from "@finances/core";
import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorText } from "../components/ErrorText.tsx";
import { useToast } from "../components/Toast.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useEditors } from "../hooks/useEditors.ts";
import { countedAmounts, dayShown, spentOf } from "../lib/countedList.ts";
import { longDay, monthLabel } from "../lib/dates.ts";
import { formatDollars, formatNet } from "../lib/format.ts";
import { groupByDay } from "../lib/groupByDay.ts";
import { paramsToQuery, queryToParams } from "../lib/hashRoute.ts";
import { coreSnapshot, displayName, type Transaction } from "../lib/merchant.ts";
import { chargesBefore, paybackFor, paybackNet, transferIds } from "../lib/paybacks.ts";
import { needsReviewCount } from "../lib/reviewCount.ts";
import {
  filterTransactions,
  knownIdsOnly,
  neighborId,
  withoutPostedTwins,
} from "../lib/transactionFilters.ts";
import { setParams, useLocation } from "../router.ts";
import { CategoryPicker } from "./transactions/CategoryPicker.tsx";
import { Filters } from "./transactions/Filters.tsx";
import { Panel } from "./transactions/Panel.tsx";
import { TxRow } from "./transactions/TxRow.tsx";
import { useChargeTitle } from "./transactions/TxTitle.tsx";
import { usePanelBesideRow } from "./transactions/usePanelBesideRow.ts";
import { useTransactions } from "./transactions/useTransactions.ts";

const HISTORY_PREFIX = "monarch:history-";

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.closest(".menu-popover") !== null);

const DaySpend = ({ cents }: { cents: number }) =>
  cents === 0 ? null : <span className={`num ${cents < 0 ? "pos" : ""}`}>{formatNet(cents)}</span>;

export const Transactions = () => {
  const { snapshot, savedFilters, allAccounts } = useData();
  const { categories } = snapshot;
  const accounts = useMemo(
    () => snapshot.accounts.filter((a) => !a.id.startsWith(HISTORY_PREFIX)),
    [snapshot.accounts],
  );
  const toast = useToast();
  const titleOf = useChargeTitle();
  const tags = snapshot.tags ?? [];
  const links = snapshot.paybackLinks ?? [];
  const editors = useEditors();
  const { params } = useLocation();
  const key = params.toString();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the query follows the URL text
  const rawQuery = useMemo(() => paramsToQuery(params), [key]);
  const query = useMemo(
    () =>
      knownIdsOnly(rawQuery, {
        accountIds: new Set(accounts.map((a) => a.id)),
        categoryIds: new Set(categories.map((c) => c.id)),
        tagIds: new Set(tags.map((t) => t.id)),
      }),
    [rawQuery, accounts, categories, tags],
  );
  const openId = params.get("tx");
  const countedParam = params.get("counted");
  const countedMonth = countedParam && isIsoMonth(countedParam) ? countedParam : null;
  const setQuery = (next: TransactionQuery) => {
    const typed = { text: undefined, minCents: undefined, maxCents: undefined };
    const sameButTyped =
      JSON.stringify({ ...next, ...typed }) === JSON.stringify({ ...query, ...typed });
    const p = queryToParams(next);
    if (openId) p.set("tx", openId);
    if (countedMonth) p.set("counted", countedMonth);
    setParams(p, sameButTyped ? "replace" : "push");
  };
  const clearScope = () => {
    const p = new URLSearchParams(params);
    p.delete("counted");
    setParams(p, "push");
  };
  const setOpenId = (id: string | null) => {
    const p = new URLSearchParams(params);
    const state = window.history.state as { txOpen?: boolean } | null;
    const pushed = state?.txOpen === true;
    if (!id) {
      p.delete("tx");
      if (openId && pushed) window.history.back();
      else setParams(p, "replace");
      return;
    }
    p.set("tx", id);
    setParams(p, openId ? "replace" : "push");
    if (!openId || pushed) window.history.replaceState({ ...state, txOpen: true }, "");
  };
  const { transactions, done, loading, error, loadMore, patch, setTags } = useTransactions(
    query,
    countedMonth,
  );
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const names = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const byId = useMemo(
    () => new Map(snapshot.transactions.map((t) => [t.id, t])),
    [snapshot.transactions],
  );
  const tagNames = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);
  const transfers = useMemo(() => transferIds(snapshot.transferPairs), [snapshot.transferPairs]);
  const reviewQueueIds = useMemo(
    () => new Set(reviewQueue(coreSnapshot(snapshot)).map((i) => i.transaction.id)),
    [snapshot],
  );
  const filtered = useMemo(
    () =>
      filterTransactions(withoutPostedTwins(transactions), query, categories, {
        titleOf,
        reviewQueueIds,
      }),
    [transactions, query, categories, titleOf, reviewQueueIds],
  );
  const groups = useMemo(() => groupByDay(filtered), [filtered]);
  const daySpend = useMemo(() => dayShown(snapshot, filtered), [snapshot, filtered]);
  const spent = useMemo(
    () => (countedMonth ? spentOf(filtered, countedAmounts(snapshot, [countedMonth])) : 0),
    [filtered, snapshot, countedMonth],
  );
  const opened = transactions.find((t) => t.id === openId);
  const grid = useRef<HTMLDivElement>(null);
  usePanelBesideRow(grid, opened?.id);
  const visibleIds = useMemo(() => groups.flatMap((g) => g.items.map((t) => t.id)), [groups]);

  useEffect(() => {
    if (!pickerId) return;
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest(".tx-picker")) setPickerId(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [pickerId]);

  const attempt = (work: Promise<unknown>) =>
    work.then(
      () => setActionError(""),
      () => setActionError("That did not save. Try again."),
    );
  const toggleReviewed = (id: string, reviewed: boolean) => {
    if (reviewed)
      toast.show("Marked reviewed", {
        label: "Undo",
        run: () => patch(id, { reviewed: false }),
        focus: `[data-tx-id="${id}"] .check-btn`,
      });
    return attempt(patch(id, { reviewed }));
  };
  const applyCategory = (row: Transaction, category: Category) => {
    setPickerId(null);
    const { categoryId = null, reviewed } = row;
    toast.show(`${displayName(row, allAccounts)} set to ${category.name}`, {
      label: "Undo",
      run: () => void attempt(patch(row.id, { categoryId, reviewed })),
    });
    return attempt(patch(row.id, { categoryId: category.id, reviewed: true }));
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
        else if (!openId) setCursorId(null);
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const ids = visibleIds;
      const id = cursorId ?? openId;
      const step = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key];
      if (step) {
        e.preventDefault();
        const next = neighborId(ids, openId ?? cursorId, step === 1 ? 1 : -1);
        setCursorId(next);
        if (openId && next) setOpenId(next);
        setPickerId(null);
        const target = document.querySelector(`[data-tx-id="${next}"]`);
        target?.scrollIntoView({ block: "nearest" });
        if (!openId) target?.querySelector<HTMLElement>(".tx-main")?.focus({ preventScroll: true });
      } else if (e.key === "r" && id) {
        const row = byId.get(id);
        if (query.reviewed === false) {
          const after = neighborId(ids, id, 1);
          const next = after === id ? neighborId(ids, id, -1) : after;
          setCursorId(next === id ? null : next);
          if (openId && next && next !== id) setOpenId(next);
        }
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
          <div className="num value">{formatDollars(spent)}</div>
        </div>
      ) : null}
      {countedMonth ? (
        <div className="chips">
          <button type="button" className="chip accent" onClick={clearScope}>
            {monthLabel(countedMonth)}
            <X size={12} aria-label="Remove month" />
          </button>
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
      <div ref={grid} className={opened ? "with-panel" : ""}>
        <div className="card">
          {groups.length === 0 && !loading ? <p className="muted pad">No results</p> : null}
          {groups.map((g) => (
            <section key={g.date} aria-label={g.date}>
              <h3 className="day-head">
                <span>{longDay(g.date)}</span>
                <DaySpend cents={daySpend.totals.get(g.date) ?? 0} />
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
                    shownCents={daySpend.rows.get(t.id)}
                    shownAsNet={daySpend.partial.has(t.id)}
                    selected={t.id === cursorId}
                    onSelect={() => {
                      setCursorId(t.id);
                      setOpenId(t.id);
                    }}
                    onToggleReviewed={() => toggleReviewed(t.id, !t.reviewed)}
                  >
                    {pickerId === t.id ? (
                      <div className="tx-picker">
                        <CategoryPicker
                          categories={categories}
                          onPick={(c) => applyCategory(t, c)}
                          onClose={() => setPickerId(null)}
                        />
                      </div>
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
