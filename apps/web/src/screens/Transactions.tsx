import {
  accountFilterOptions,
  bankHits,
  type Category,
  categoryParts,
  isIsoMonth,
  listedSpentCents,
  MAX_ROWS_PER_CALL,
  merchantNames,
  paybackNet,
  type TransactionQuery,
  wantedCategoryIds,
} from "@finances/core";
import { Plus, X } from "lucide-react";
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "../components/Button.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { Lazy, lazyPart } from "../components/lazyPart.tsx";
import { useToast } from "../components/Toast.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useEditors } from "../hooks/useEditors.ts";
import { usePhone } from "../hooks/usePhone.ts";
import { categorySections } from "../lib/categorySections.ts";
import { closeByBack } from "../lib/closeByBack.ts";
import { TRANSACTION_NOT_FOUND } from "../lib/copy.ts";
import { dayShown } from "../lib/countedList.ts";
import { monthLabel } from "../lib/dates.ts";
import { formatNet } from "../lib/format.ts";
import { groupByDay } from "../lib/groupByDay.ts";
import {
  buildHash,
  groupingOf,
  paramsToQuery,
  queryToParams,
  withGrouping,
} from "../lib/hashRoute.ts";
import {
  coreSnapshot,
  coreTransactions,
  displayName,
  neverPosted,
  type Transaction,
} from "../lib/merchant.ts";
import { exitMs } from "../lib/motion.ts";
import { chargesFor, paybackFor, transferIds } from "../lib/paybacks.ts";
import type { Entry } from "../lib/renderedPrefix.ts";
import { needsReviewCount, reviewIdsOf } from "../lib/reviewCount.ts";
import {
  filterTransactions,
  isEmptyQuery,
  knownIdsOnly,
  listedRows,
  neighborId,
  sameQuery,
  UNCATEGORIZED,
} from "../lib/transactionFilters.ts";
import { categoryUndo } from "../lib/transactionPatch.ts";
import { cancelScrollRestore, readLocation, setParams, useLocation } from "../router.ts";
import { CategorySection } from "./transactions/CategorySection.tsx";
import { DayGroup, NO_IDS } from "./transactions/DayGroup.tsx";
import { Filters } from "./transactions/Filters.tsx";
import { GrowSentinel } from "./transactions/GrowSentinel.tsx";
import { ListTotalFigure } from "./transactions/ListTotalFigure.tsx";
import { TipCard } from "./transactions/MerchantTip.tsx";
import { Panel, PENDING_GONE } from "./transactions/Panel.tsx";
import { useChargeTitle } from "./transactions/TxTitle.tsx";
import { useHold } from "./transactions/useHold.ts";
import { useListTotals } from "./transactions/useListTotals.ts";
import { usePanelBesideRow } from "./transactions/usePanelBesideRow.ts";
import { useRenderedCount } from "./transactions/useRenderedCount.ts";
import { useScrollAnchor } from "./transactions/useScrollAnchor.ts";
import { useSelection } from "./transactions/useSelection.ts";
import { useTransactions } from "./transactions/useTransactions.ts";

const NO_ENTRIES: Entry[] = [];
const addEntry = lazyPart(() => import("./transactions/AddEntry.tsx").then((m) => m.AddEntry));

const selectBar = lazyPart(() => import("./transactions/SelectBar.tsx").then((m) => m.SelectBar));

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  target.getAttribute("type") !== "checkbox" &&
  (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.closest(".menu-popover") !== null);

const focusedRowId = (): string | null =>
  document.activeElement?.closest("[data-tx-id]")?.getAttribute("data-tx-id") ?? null;

const holds = (group: { items: Transaction[] }, id: string | null): boolean =>
  id !== null && group.items.some((t) => t.id === id);

export const Transactions = () => {
  const { snapshot, today, savedFilters, allAccounts, hiddenIds } = useData();
  const { categories } = snapshot;
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const phone = usePhone();
  const add = (
    <Button className="add-entry" aria-label="Add" onClick={() => setAdding(true)}>
      <Plus size={phone ? 16 : 14} strokeWidth={2} aria-hidden="true" />
      {phone ? null : "Add"}
    </Button>
  );
  const titleOf = useChargeTitle();
  const tags = snapshot.tags ?? [];
  const merchants = useMemo(
    () => merchantNames(coreTransactions(snapshot.transactions)),
    [snapshot.transactions],
  );
  const links = snapshot.paybackLinks ?? [];
  const editors = useEditors();
  const { params } = useLocation();
  const withoutOpen = new URLSearchParams(params);
  withoutOpen.delete("tx");
  const key = withoutOpen.toString();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the query follows the URL text, not the open row
  const rawQuery = useMemo(() => paramsToQuery(params), [key]);
  const accounts = useMemo(
    () =>
      accountFilterOptions(
        { accounts: allAccounts, transactions: snapshot.transactions },
        rawQuery.accountIds ?? rawQuery.exceptAccountIds,
      ),
    [allAccounts, snapshot.transactions, rawQuery],
  );
  const query = useMemo(
    () =>
      knownIdsOnly(rawQuery, {
        accountIds: new Set(accounts.flatMap((a) => a.accountIds)),
        categoryIds: new Set([UNCATEGORIZED.id, ...categories.map((c) => c.id)]),
        tagIds: new Set(tags.map((t) => t.id)),
      }),
    [rawQuery, accounts, categories, tags],
  );
  const openId = params.get("tx");
  const grouping = groupingOf(params);
  const byCategory = grouping === "category";
  const loaded = categories.length > 0 && accounts.length > 0;
  useEffect(() => {
    if (!loaded || sameQuery(rawQuery, query)) return;
    const p = queryToParams(query);
    for (const keep of ["tx", "counted", "group"]) {
      const value = params.get(keep);
      if (value) p.set(keep, value);
    }
    setParams(p, "replace");
  }, [loaded, rawQuery, query, params]);
  const countedParam = params.get("counted");
  const countedMonth = countedParam && isIsoMonth(countedParam) ? countedParam : null;
  const changeView = (p: URLSearchParams, mode: "push" | "replace") => {
    const state = window.history.state as Record<string, unknown> | null;
    if (state?.selecting) setParams(p, "replace", state);
    else setParams(p, mode);
  };
  const setQuery = (next: TransactionQuery) => {
    const typed = { text: undefined, minCents: undefined, maxCents: undefined };
    const sameButTyped =
      JSON.stringify({ ...next, ...typed }) === JSON.stringify({ ...query, ...typed });
    const p = withGrouping(queryToParams(next), grouping);
    if (openId) p.set("tx", openId);
    if (countedMonth) p.set("counted", countedMonth);
    changeView(p, sameButTyped ? "replace" : "push");
  };
  const clearScope = () => {
    const p = new URLSearchParams(params);
    p.delete("counted");
    changeView(p, "push");
  };
  // A second close before the first history.back() lands must not go back again (#470).
  const backPending = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: openId changing means the back landed
  useEffect(() => {
    backPending.current = false;
  }, [openId]);
  const setOpenId = (id: string | null) => {
    const p = new URLSearchParams(params);
    const state = window.history.state as { txOpen?: boolean } | null;
    const pushed = state?.txOpen === true;
    if (!id) {
      p.delete("tx");
      if (openId && pushed) {
        if (!backPending.current) {
          backPending.current = true;
          closeByBack(buildHash(readLocation().path, p));
        }
      } else setParams(p, "replace");
      return;
    }
    p.set("tx", id);
    setParams(
      p,
      openId ? "replace" : "push",
      !openId || pushed ? { ...state, txOpen: true } : null,
    );
  };
  const {
    transactions,
    done,
    pagedTo,
    wholeFor,
    loading,
    error,
    loadMore,
    patch,
    renameAll,
    editLines,
    setTags,
  } = useTransactions(query, countedMonth);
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
  // Every day group takes this set, so a new one on each render redraws every row.
  const unposted = useMemo(
    () => new Set(transactions.filter((t) => neverPosted(snapshot, t)).map((t) => t.id)),
    [transactions, snapshot],
  );
  const reviewQueueIds = reviewIdsOf(snapshot);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [heldOpen, setHeldOpen] = useState<string | null>(null);
  // While the list lags the query, its rows are the old ones, so a click must not open one.
  const deferredQuery = useDeferredValue(query);
  const listLags = JSON.stringify(query) !== JSON.stringify(deferredQuery);
  const filtered = useMemo(() => {
    const keep = heldOpen ? new Set([...leaving, heldOpen]) : leaving;
    const held = keep.size > 0;
    const source = held
      ? transactions.map((t) => (keep.has(t.id) ? { ...t, reviewed: false } : t))
      : transactions;
    const queue = held ? new Set([...reviewQueueIds, ...keep]) : reviewQueueIds;
    const kept = filterTransactions(listedRows(snapshot, source), deferredQuery, categories, {
      titleOf,
      reviewQueueIds: queue,
    });
    if (!held) return kept;
    const real = new Map(transactions.map((t) => [t.id, t]));
    return kept.map((t) => real.get(t.id) ?? t);
  }, [
    snapshot,
    transactions,
    deferredQuery,
    categories,
    titleOf,
    reviewQueueIds,
    leaving,
    heldOpen,
  ]);
  const hits = useMemo(
    () => bankHits(filtered, deferredQuery.text, categories, { titleOf }),
    [filtered, deferredQuery.text, categories, titleOf],
  );
  const nets = useMemo(
    () => new Map(filtered.map((t) => [t.id, paybackNet(t, links, byId)])),
    [filtered, links, byId],
  );
  const toReview = useMemo(() => needsReviewCount(snapshot), [snapshot]);
  const days = useMemo(() => (byCategory ? [] : groupByDay(filtered)), [filtered, byCategory]);
  const wanted = useMemo(
    () => wantedCategoryIds(deferredQuery, snapshot.categories),
    [deferredQuery, snapshot.categories],
  );
  const { counting, complete, whole, current } = useListTotals({
    rows: filtered,
    unread: done ? undefined : pagedTo,
    pagedTo,
    from: deferredQuery.from,
    byCategory,
  });
  const sections = useMemo(() => {
    if (!byCategory) return [];
    if (done || !whole)
      return categorySections(counting, filtered, wanted).map((s) =>
        done && complete(s.items) ? s : { ...s, group: { ...s.group, cents: 0 } },
      );
    const loaded = new Set(transactions.map((t) => t.id));
    const unloaded = filterTransactions(
      listedRows(counting, counting.transactions),
      deferredQuery,
      categories,
      { titleOf, reviewQueueIds },
    ).filter((t) => !loaded.has(t.id));
    return categorySections(counting, [...filtered, ...unloaded], wanted).map((s) => ({
      ...s,
      group: current ? s.group : { ...s.group, cents: 0 },
      items: s.items.filter((t) => loaded.has(t.id)),
    }));
  }, [
    byCategory,
    done,
    whole,
    current,
    complete,
    counting,
    filtered,
    transactions,
    deferredQuery,
    wanted,
    categories,
    titleOf,
    reviewQueueIds,
  ]);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const toggleSection = useCallback(
    (key: string) =>
      setClosed((held) => {
        const next = new Set(held);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    [],
  );
  // The rows each heading holds right now: a closed category holds none.
  const blocks = useMemo(
    () =>
      byCategory
        ? sections.map((s) => ({ key: s.group.key, items: closed.has(s.group.key) ? [] : s.items }))
        : days.map((g) => ({ key: g.date, items: g.items })),
    [byCategory, sections, days, closed],
  );
  const queryText = JSON.stringify(deferredQuery);
  const entries = useMemo(
    () =>
      blocks.flatMap((b) =>
        b.items.map((t, i) => ({ key: t.id, row: true, cutAfter: i === b.items.length - 1 })),
      ),
    [blocks],
  );
  const firstQuery = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list restarts at the top when the filter changes
  useEffect(() => {
    if (firstQuery.current) firstQuery.current = false;
    else if (window.scrollY > 0) window.scrollTo(0, 0);
  }, [queryText]);
  const spent = useMemo(
    () => (countedMonth ? listedSpentCents(coreSnapshot(snapshot), filtered, wanted) : 0),
    [filtered, snapshot, countedMonth, wanted],
  );
  const opened = transactions.find((t) => t.id === openId);
  const openedCharges = useMemo(
    () =>
      opened && opened.amountCents > 0
        ? chargesFor(snapshot.transactions, opened, links).filter(
            (c) => names.get(c.categoryId ?? "")?.kind !== "income",
          )
        : [],
    [opened, snapshot.transactions, links, names],
  );
  const grid = useRef<HTMLDivElement>(null);
  usePanelBesideRow(grid, opened?.id);
  useScrollAnchor();
  const visibleIds = useMemo(() => [...new Set(entries.map((e) => e.key))], [entries]);
  const rendered = useRenderedCount(
    byCategory ? NO_ENTRIES : entries,
    [openId, cursorId],
    `${queryText}|${countedMonth}|${grouping}`,
  );
  // Days draw a growing window of rows. Category headings all draw, each with every row it holds
  // while open, so every total stays on screen with its rows.
  const taken = useMemo(() => {
    const out = new Map<string, number>();
    let left = byCategory ? Number.POSITIVE_INFINITY : rendered.rows;
    for (const b of blocks) {
      if (left <= 0) break;
      const take = Math.min(left, b.items.length);
      out.set(b.key, take);
      left -= take;
    }
    return out;
  }, [blocks, byCategory, rendered.rows]);
  const shownDays = useMemo(() => days.filter((g) => taken.has(g.date)), [days, taken]);
  // Day totals are read only for the rows on the page. A catch-up after a save then recounts the
  // months on screen, not every month the filter matches.
  const daySpend = useMemo(
    () =>
      dayShown(
        counting,
        shownDays.flatMap((g) => g.items),
        wanted,
      ),
    [counting, shownDays, wanted],
  );
  const parts = useMemo(
    () => categoryParts(coreSnapshot(counting), filtered, wanted),
    [counting, filtered, wanted],
  );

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
  const collapse = (id: string) => {
    setLeaving((held) => new Set(held).add(id));
    setTimeout(
      () =>
        setLeaving((held) => {
          const rest = new Set(held);
          rest.delete(id);
          return rest;
        }),
      exitMs(),
    );
  };
  const leaveAfterReview = (id: string) => {
    const after = neighborId(visibleIds, id, 1);
    const before = neighborId(visibleIds, id, -1);
    const next = after === id ? (before === id ? null : before) : after;
    collapse(id);
    if (cursorId === id || openId === id) setCursorId(next);
    if (openId === id) setOpenId(next);
    const focused = document.activeElement;
    if (focused === document.body || focused?.closest(`[data-tx-id="${id}"]`))
      requestAnimationFrame(() => {
        const target = next
          ? document.querySelector<HTMLElement>(`[data-tx-id="${next}"] .check-btn`)
          : document.querySelector<HTMLElement>("main h1");
        target?.focus({ preventScroll: true });
      });
  };
  useEffect(() => {
    if (!heldOpen || openId === heldOpen) return;
    if (byId.get(heldOpen)?.reviewed) collapse(heldOpen);
    setHeldOpen(null);
  });
  const toggleReviewed = (id: string, reviewed: boolean) => {
    if (reviewed && query.reviewed === false && visibleIds.includes(id)) {
      if (openId === id) setHeldOpen(id);
      else leaveAfterReview(id);
    }
    if (!reviewed && heldOpen === id) setHeldOpen(null);
    toast.show(reviewed ? "Marked reviewed" : "Marked unreviewed", {
      label: "Undo",
      run: () => patch(id, { reviewed: !reviewed }),
      focus: `[data-tx-id="${id}"] .check-btn`,
    });
    return attempt(patch(id, { reviewed }));
  };
  const applyCategory = (row: Transaction, category: Category) => {
    setPickerId(null);
    const { reviewed } = row;
    toast.show(`${displayName(row, allAccounts)} set to ${category.name}`, {
      label: "Undo",
      run: () => void attempt(patch(row.id, { ...categoryUndo(row), reviewed })),
    });
    return attempt(patch(row.id, { categoryId: category.id, reviewed: true }));
  };

  const selection = useSelection(
    visibleIds,
    `${queryText}|${countedMonth}`,
    buildHash(readLocation().path, params),
  );
  const { chosen } = selection;
  const chosenRows = useMemo(
    () => (chosen ? filtered.filter((t) => chosen.has(t.id)) : []),
    [chosen, filtered],
  );
  const narrowed = !isEmptyQuery(deferredQuery) || countedMonth !== null;
  const every =
    narrowed && done && visibleIds.length > 0 && visibleIds.length <= MAX_ROWS_PER_CALL
      ? visibleIds.length
      : null;
  useEffect(() => {
    if (openId && chosen) selection.drop();
  });
  const pick = (id: string) => {
    if (!selection.toggle(id)) toast.refuse(`${MAX_ROWS_PER_CALL} is the most at once`);
  };
  const startSelecting = (id?: string) => {
    selectBar.preload().catch(() => {});
    selection.start(id);
    setPickerId(null);
    setCursorId(null);
  };
  const hold = useHold((id) => {
    if (chosen) pick(id);
    else if (!openId) startSelecting(id);
  });

  const actions = { setOpenId, toggleReviewed, applyCategory, pick: chosen ? pick : null };
  const latest = useRef(actions);
  latest.current = actions;
  const clickedId = useRef<string | null>(null);
  const selectRow = useCallback((id: string) => {
    if (latest.current.pick) return latest.current.pick(id);
    clickedId.current = id;
    setCursorId(id);
    latest.current.setOpenId(id);
  }, []);
  const toggleRow = useCallback(
    (t: Transaction) => latest.current.toggleReviewed(t.id, !t.reviewed),
    [],
  );
  const pickFor = useCallback(
    (t: Transaction, c: Category) => latest.current.applyCategory(t, c),
    [],
  );
  const closePicker = useCallback(() => setPickerId(null), []);

  const rowProps = (items: Transaction[]) => ({
    names,
    tagNames,
    nets,
    hits,
    parts,
    transfers,
    neverPosted: unposted,
    reviewIds: reviewQueueIds,
    categories,
    selectedId: holds({ items }, cursorId) ? cursorId : null,
    leaving: leaving.size > 0 && items.some((t) => leaving.has(t.id)) ? leaving : NO_IDS,
    pickerId: holds({ items }, pickerId) ? pickerId : null,
    picked: chosen,
    onSelect: selectRow,
    onToggleReviewed: toggleRow,
    onPick: pickFor,
    onClosePicker: closePicker,
  });

  const pendingNav = useRef<{ id: string; focus: boolean } | null>(null);
  const finishNav = () => {
    const pending = pendingNav.current;
    const target = pending && document.querySelector(`[data-tx-id="${pending.id}"]`);
    if (!pending || !target) return;
    pendingNav.current = null;
    // WebKit does not scroll to a row inside a skipped day box, so draw the box for the scroll.
    const box = target.closest<HTMLElement>(".day-rows");
    if (box) box.style.contentVisibility = "visible";
    target.scrollIntoView({ block: "nearest" });
    if (box) box.style.contentVisibility = "";
    if (pending.focus)
      target.querySelector<HTMLElement>(".tx-main")?.focus({ preventScroll: true });
  };

  const openedId = opened?.id;
  useEffect(() => {
    if (!openedId) return;
    setCursorId(openedId);
    const fromClick = clickedId.current === openedId;
    clickedId.current = null;
    const reveal = () => {
      const row = document.querySelector(`[data-tx-id="${openedId}"]`);
      if (!row) return;
      const { top, bottom } = row.getBoundingClientRect();
      const inside = top >= 0 && bottom <= window.innerHeight;
      row.scrollIntoView({ block: inside ? "nearest" : "center" });
    };
    if (!fromClick) reveal();
    const frame = requestAnimationFrame(() => {
      cancelScrollRestore();
      if (!fromClick) reveal();
    });
    return () => cancelAnimationFrame(frame);
  }, [openedId]);

  const openedPending = useRef<string | null>(null);
  const reportedGone = useRef<string | null>(null);
  useEffect(() => {
    if (opened?.pending) openedPending.current = opened.id;
    if (!openId || openedId || loading || hiddenIds.has(openId)) return;
    const replaced = openedPending.current === openId && !byId.has(openId);
    if (replaced || done) {
      if (reportedGone.current !== openId)
        toast.refuse(replaced ? PENDING_GONE : TRANSACTION_NOT_FOUND);
      setOpenId(null);
    }
  });

  useEffect(finishNav);

  // A layout effect, so the keys work as soon as the rows are on screen, not after a later flush.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (chosen) {
          if (!isTyping(e.target)) selection.done();
        } else if (pickerId) setPickerId(null);
        else if (!openId) setCursorId(null);
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const ids = visibleIds;
      const focused = focusedRowId();
      const id = focused ?? cursorId ?? openId;
      const step = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key];
      if (step) {
        e.preventDefault();
        const next = neighborId(ids, focused ?? openId ?? cursorId, step === 1 ? 1 : -1);
        setCursorId(next);
        if (openId && next) setOpenId(next);
        setPickerId(null);
        pendingNav.current = next ? { id: next, focus: !openId } : null;
        finishNav();
      } else if (e.key === "r" && id && !chosen) {
        const row = byId.get(id);
        if (row && !row.reviewed) {
          toggleReviewed(id, true);
          toast.show(`Reviewed ${displayName(row, allAccounts)}`, {
            label: "Undo",
            run: () => patch(id, { reviewed: false }),
            focus: `[data-tx-id="${id}"] .check-btn`,
          });
        }
      } else if (e.key === "c" && id && !chosen) {
        e.preventDefault();
        setPickerId(id);
      } else if (
        e.key === "Enter" &&
        !chosen &&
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
        {toReview > 0 ? <span className="muted small">{toReview} to review</span> : null}
        <button
          type="button"
          className="btn ghost"
          style={{ visibility: chosen ? "hidden" : "visible" }}
          disabled={!!openId || blocks.length === 0}
          onClick={() => startSelecting()}
        >
          Select
        </button>
        {phone ? null : add}
      </PageHead>
      {adding ? (
        <Suspense fallback={null}>
          <Lazy part={addEntry} props={{ onClose: () => setAdding(false) }} />
        </Suspense>
      ) : null}
      {countedMonth ? (
        <div className="hero-fig">
          <div className="label">Spent in {monthLabel(countedMonth)}</div>
          <div className={`num value ${spent < 0 ? "pos" : ""}`}>{formatNet(spent)}</div>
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
        beside={phone ? add : null}
        query={query}
        accounts={accounts}
        categories={categories}
        tags={tags}
        merchants={merchants}
        savedFilters={savedFilters}
        grouping={grouping}
        onGrouping={(next) => changeView(withGrouping(params, next), "push")}
        onChange={setQuery}
        onSave={(name) =>
          editors.saveFilter(name, query).then(
            () => {
              setActionError("");
              return true;
            },
            () => {
              setActionError("That did not save. Try again.");
              return false;
            },
          )
        }
        onDelete={(filter) => {
          const at = savedFilters.findIndex((f) => f.id === filter.id);
          return editors.deleteFilter(filter.id).then(
            () =>
              toast.show(`Deleted ${filter.name}`, {
                label: "Undo",
                run: () => attempt(editors.saveFilter(filter.name, filter.query, at)),
              }),
            () => setActionError("That did not save. Try again."),
          );
        }}
      >
        {countedMonth ? null : (
          <ListTotalFigure
            wholeFor={wholeFor}
            rowsLag={listLags}
            query={deferredQuery}
            rows={filtered}
            grouped={byCategory}
          />
        )}
      </Filters>
      <ErrorText message={error || actionError} />
      <div ref={grid} className={opened ? "with-panel" : ""} {...hold}>
        <TipCard inert={listLags}>
          {blocks.length === 0 && !loading && !error ? (
            <p className="muted pad">No results</p>
          ) : null}
          {shownDays.map((g) => (
            <DayGroup
              today={today}
              key={g.date}
              group={g}
              spendCents={complete(g.items) ? (daySpend.totals.get(g.date) ?? 0) : 0}
              shown={daySpend.rows}
              partial={daySpend.partial}
              {...rowProps(g.items)}
            />
          ))}
          {sections.flatMap((s) => {
            const take = taken.get(s.group.key);
            if (take === undefined) return [];
            const drawn = take < s.items.length ? { ...s, items: s.items.slice(0, take) } : s;
            return [
              <CategorySection
                key={s.group.key}
                section={drawn}
                open={!closed.has(s.group.key)}
                onToggle={toggleSection}
                {...rowProps(drawn.items)}
              />,
            ];
          })}
          {rendered.all ? null : <GrowSentinel key={rendered.rows} onNear={rendered.grow} />}
          {!done && rendered.all && transactions.length > 0 ? (
            <div className="pad">
              <button type="button" className="btn ghost" disabled={loading} onClick={loadMore}>
                {loading ? "Loading" : "Load older"}
              </button>
            </div>
          ) : null}
        </TipCard>
        {opened ? (
          <Panel
            tx={opened}
            categories={categories}
            tags={tags}
            net={paybackNet(opened, links, byId)}
            charges={openedCharges}
            paybackChargeId={paybackFor(opened, links)?.chargeId ?? ""}
            onSetPayback={(chargeId) => editors.setPayback(opened.id, chargeId)}
            onSetTags={setTags}
            onCreateTag={editors.createTag}
            onSave={(change) => patch(opened.id, change)}
            onRenameAll={(from, to) => renameAll(from, to, opened.id)}
            onSetRecurring={editors.setRecurring}
            onAddBill={editors.addBill}
            onEditLines={(change) => editLines(opened.id, change)}
            onToggleReviewed={(reviewed) => toggleReviewed(opened.id, reviewed)}
            onGone={() => {
              reportedGone.current = opened.id;
            }}
            onDeleting={() => {
              const next = neighborId(visibleIds, opened.id, 1);
              setCursorId(next === opened.id ? neighborId(visibleIds, opened.id, -1) : next);
            }}
            onClose={(byMouse) => {
              if (byMouse) setCursorId(null);
              setOpenId(null);
            }}
          />
        ) : null}
      </div>
      {chosen ? (
        <Suspense fallback={null}>
          <Lazy
            part={selectBar}
            props={{
              rows: chosenRows,
              every,
              busy: listLags || loading,
              categories,
              tags,
              onAll: selection.all,
              onNone: selection.none,
              onDone: selection.done,
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
};
