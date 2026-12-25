import type { Category, Rule } from "@finances/core";
import { isDone } from "@finances/views/review/queue";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { deleteJson, postJson } from "../../api.ts";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { useEditors } from "../../hooks/useEditors.ts";
import { deleteRule, saveRule } from "../../lib/edits.ts";
import { formatSigned } from "../../lib/format.ts";
import { displayName } from "../../lib/merchant.ts";
import { needsReviewCount } from "../../lib/reviewCount.ts";
import { ruleFromTransaction, ruleMatches } from "../../lib/rules.ts";
import { applyTxPatch, type TxPatch } from "../../lib/transactionPatch.ts";
import { inBackground } from "../../telemetry/index.ts";
import { type ReviewItem, type ReviewTransaction, reviewQueue } from "./contract.ts";
import { coveringRule } from "./covered.ts";
import { nextCursor, restoreCursor, type SavedCursor } from "./cursor.ts";
import type { Command, Mode } from "./keys.ts";
import { patchFor } from "./preview.ts";
import { returned, withReturned } from "./returned.ts";
import * as saves from "./saves.ts";
import { inverse, isNoop, type ReviewPatch } from "./undo.ts";
import { writeTransaction } from "./writes.ts";

interface Undo {
  seq: number;
  toastId?: number;
  index: number;
  befores: { id: string; before: ReviewPatch }[];
  extraUndo?: (() => Promise<unknown>) | undefined;
}

const session: {
  undos: Undo[];
  items: ReviewItem[];
  cursor: number | null;
  saved: SavedCursor | null;
  undoEntry?: (entry: Undo) => Promise<unknown>;
} = { undos: [], items: [], cursor: null, saved: null };

const ruleMessage = (name: string, made: boolean, updated: number) =>
  `${made ? `Rule saved for ${name}` : `Confirmed ${name}`}${updated ? `. ${updated} updated` : ""}`;

interface Applied {
  message: string;
  extraUndo?: (() => Promise<unknown>) | undefined;
  also?: { index: number; tx: ReviewTransaction }[];
  pending?: Promise<unknown> | undefined;
  changes?: boolean;
}

export const useReview = () => {
  const { snapshot, allAccounts, demo, editSnapshot, latestTransactions } = useData();
  const toast = useToast();
  const editors = useEditors();
  const [error, run] = useAction();
  const fresh = useMemo(() => reviewQueue(snapshot), [snapshot]);
  const [visit] = useState(() => ({}));
  useSyncExternalStore(saves.subscribe, saves.savesVersion, saves.savesVersion);
  const settledOrSaving = (item: ReviewItem | undefined, tx: ReviewTransaction) =>
    isDone(item, tx) || saves.earlierSave(visit, tx.id)?.kind === "link";
  const [start] = useState(() => {
    // Picked once, so it must see an edit made a moment ago whose paint is still pending.
    const latest = { ...snapshot, transactions: latestTransactions() };
    if (session.items.length) {
      const byId = new Map(latest.transactions.map((t) => [t.id, t as ReviewTransaction]));
      const done = session.items.map((i) =>
        settledOrSaving(i, byId.get(i.transaction.id) ?? i.transaction),
      );
      const ids = session.items.map((i) => i.transaction.id);
      return { items: session.items, cursor: restoreCursor(ids, done, session.saved) };
    }
    const queue = latest.transactions === snapshot.transactions ? fresh : reviewQueue(latest);
    return { items: queue, cursor: queue.length ? 0 : null };
  });
  const [items, setItems] = useState<ReviewItem[]>(start.items);
  const [cursor, setCursor] = useState<number | null>(start.cursor);
  const [mode, setMode] = useState<Mode>("card");
  const [, tick] = useState(0);
  const waiting = useRef<{ command: Command; on: string | undefined }[]>([]);
  const draining = useRef(false);
  const holding = useRef(false);
  const committed = useRef<(() => void) | null>(null);
  const current = useRef<(command: Command, on?: string) => unknown>(() => undefined);

  useEffect(() => {
    session.items = items;
    session.cursor = cursor;
    session.saved =
      tx && cursor !== null ? { id: tx.id, index: cursor, done: done[cursor] === true } : null;
    committed.current?.();
    committed.current = null;
  });

  const present = useMemo(
    () => new Set(snapshot.transactions.map((t) => t.id)),
    [snapshot.transactions],
  );
  const stays = (i: ReviewItem) => present.has(i.transaction.id);
  const kept = items.filter(stays);
  const back = returned(items, fresh);
  if (kept.length < items.length) {
    setItems(kept);
    if (cursor !== null)
      setCursor(
        kept.length ? Math.min(items.slice(0, cursor).filter(stays).length, kept.length - 1) : null,
      );
  } else if (back.length > 0) {
    const merged = withReturned(items, back);
    setItems(merged);
    if (cursor === null)
      setCursor(merged.findIndex((m) => back.some((b) => b.transaction.id === m.transaction.id)));
  }

  const nameOf = (t: ReviewTransaction) => displayName(t, allAccounts);

  const live = useMemo(() => {
    const byId = new Map(snapshot.transactions.map((t) => [t.id, t as ReviewTransaction]));
    return items.map((item) => byId.get(item.transaction.id) ?? item.transaction);
  }, [items, snapshot.transactions]);
  const done = live.map((t, i) => settledOrSaving(items[i], t));
  const item = cursor === null ? null : (items[cursor] ?? null);
  const tx = cursor === null ? null : (live[cursor] ?? null);

  const go = (index: number) => {
    setCursor(index);
    setMode("card");
  };

  const drop = (entry: Undo) => {
    session.undos = session.undos.filter((u) => u !== entry);
    if (entry.toastId !== undefined) toast.dismiss(entry.toastId);
    saves.changed();
  };

  const revert = async (entry: Undo) => {
    for (const b of entry.befores)
      await editSnapshot(
        (s) => applyTxPatch(s, b.id, b.before as TxPatch),
        () => writeTransaction(b.id, b.before, true),
      );
    await entry.extraUndo?.();
  };

  const undoEntry = async (entry: Undo) => {
    if (!session.undos.includes(entry)) return;
    drop(entry);
    const ids = entry.befores.map((b) => b.id);
    const save = { ids, visit, seq: entry.seq, kind: "undo" as const };
    await saves.track(save, revert(entry)).then(
      () => run(async () => go(entry.index)),
      (e: unknown) => saves.fail(e),
    );
  };
  session.undoEntry = undoEntry;

  useEffect(() => {
    const failed = saves.takeFailure();
    if (!failed) return;
    const at = items.findIndex((i) => i.transaction.id === failed.id);
    if (at >= 0) go(at);
    run(() => Promise.reject(failed.error));
  });

  const applyNow = (index: number, patch: ReviewPatch, applied: Applied, seq = saves.nextSeq()) => {
    const target = live[index];
    if (!target) return;
    if (!applied.changes && !applied.also?.length && isNoop(target, patch)) {
      setMode("card");
      setCursor(nextCursor(done, index));
      return;
    }
    const targets = [{ index, tx: target }, ...(applied.also ?? [])];
    const befores = targets.map((t) => ({ id: t.tx.id, before: inverse(t.tx, patch) }));
    const entry: Undo = { seq, index, befores, extraUndo: applied.extraUndo };
    session.undos = [...session.undos, entry].sort((a, b) => a.seq - b.seq);
    saves.changed();
    entry.toastId = toast.show(applied.message, {
      label: "Undo",
      run: () => session.undoEntry?.(entry),
    });
    const closed = new Set(targets.map((t) => t.index));
    setMode("card");
    setCursor(
      nextCursor(
        done.map((d, i) => d || closed.has(i)),
        index,
      ),
    );
    const writes = targets.map((t) =>
      editSnapshot(
        (s) => applyTxPatch(s, t.tx.id, patch as TxPatch),
        () => writeTransaction(t.tx.id, patch, true),
      ),
    );
    Promise.all([...writes, applied.pending]).catch((e: unknown) => {
      drop(entry);
      saves.fail(e, target.id);
    });
  };
  const apply = (index: number, patch: ReviewPatch, applied: Applied) =>
    run(async () => applyNow(index, patch, applied));

  const createRule = (target: ReviewTransaction, categoryId: string) => {
    const body = ruleFromTransaction(target, categoryId);
    if (!body) return undefined;
    const provisional: Rule = { id: `local-${Date.now()}`, ...body };
    const saved: Promise<Rule> = demo
      ? Promise.resolve(provisional)
      : inBackground(() => postJson<Rule>("/api/rules", body));
    const pending = editSnapshot(
      (s) => saveRule(s, provisional),
      () =>
        saved.then((rule) =>
          editSnapshot(
            (s) => saveRule(deleteRule(s, provisional.id), rule),
            async () => {},
          ),
        ),
    );
    const drop = async () => {
      const rule = await saved;
      await editSnapshot(
        (s) => deleteRule(s, rule.id),
        () => (demo ? Promise.resolve() : deleteJson(`/api/rules/${rule.id}`)),
      );
    };
    return { rule: provisional, drop, pending };
  };

  const move = (step: 1 | -1) => {
    if (cursor === null) return;
    const to = cursor + step;
    if (to >= 0 && to < items.length) go(to);
  };
  const undo = async () => {
    const link = saves.earlierLink(visit);
    const last = session.undos.at(-1);
    if (!link || link.seq < (last?.seq ?? 0)) return last ? undoEntry(last) : undefined;
    holding.current = true;
    await link.settled;
    holding.current = false;
    const made = session.undos.find((u) => u.seq === link.seq);
    return made ? undoEntry(made) : undefined;
  };

  const setCategory = (categoryId: string) => {
    const name = snapshot.categories.find((c) => c.id === categoryId)?.name ?? "category";
    return cursor !== null && tx
      ? apply(cursor, { categoryId, reviewed: true }, { message: `${nameOf(tx)} set to ${name}` })
      : undefined;
  };

  const rule = async () => {
    if (cursor === null || !tx || !item || item.kind === "refund") return;
    const categoryId = tx.categoryId;
    if (!categoryId) return setMode("picker");
    return run(async () => {
      const covering = coveringRule(snapshot.rules, tx, categoryId);
      const made = covering ? undefined : createRule(tx, categoryId);
      const matcher = covering ?? made?.rule;
      const also = live.flatMap((t, index) =>
        matcher && index !== cursor && !done[index] && items[index]?.kind !== "refund"
          ? ruleMatches(matcher, t)
            ? [{ index, tx: t }]
            : []
          : [],
      );
      const message = ruleMessage(nameOf(tx), Boolean(made), also.length);
      applyNow(
        cursor,
        { categoryId, reviewed: true },
        { message, extraUndo: made?.drop, also, pending: made?.pending, changes: Boolean(made) },
      );
    });
  };

  const payback = async () => {
    const match = item?.match;
    if (cursor === null || !tx || !match) return;
    const charge = snapshot.transactions.find((t) => t.id === match.chargeId);
    if (!charge) return;
    holding.current = true;
    const seq = saves.nextSeq();
    const confirm = async () => {
      const link = await editors.replacePayback(match.paybackId, match.chargeId).finally(() => {
        holding.current = false;
      });
      applyNow(
        cursor,
        { reviewed: true },
        {
          message: `${nameOf(tx)} paid back ${nameOf(charge)}`,
          extraUndo: link ? () => editors.removePayback(link) : undefined,
          changes: true,
        },
        seq,
      );
    };
    return saves.track({ ids: [tx.id], visit, seq, kind: "link" }, confirm()).then(
      () => run(async () => {}),
      (e: unknown) => saves.fail(e, tx.id),
    );
  };

  const execute = (command: Command, on?: string) => {
    if (on !== undefined && on !== tx?.id) return;
    if (command.type === "undo") return undo();
    if (command.type === "close") return setMode("card");
    if (command.type === "next") return move(1);
    if (command.type === "prev") return move(-1);
    if (cursor === null || !item || !tx) return;
    const save = saves.earlierSave(visit, tx.id);
    if (save)
      return save.kind === "undo"
        ? save.settled.then(() => current.current(command, tx.id))
        : undefined;
    if (command.type === "other") return item.kind === "refund" ? undefined : setMode("picker");
    if (command.type === "payback") return payback();
    const patch = patchFor(command, item, tx);
    if (command.type === "confirm")
      return patch
        ? apply(cursor, patch, { message: `Confirmed ${nameOf(tx)}` })
        : setMode("picker");
    if (command.type === "exclude" && patch)
      return apply(cursor, patch, {
        message:
          item.kind === "refund"
            ? `Spending ${formatSigned(tx.amountCents)}`
            : `Excluded ${nameOf(tx)}`,
      });
    if (command.type === "rule") return rule();
    const categoryId = patch?.categoryId;
    return command.type === "pick" && categoryId ? setCategory(categoryId) : undefined;
  };

  current.current = execute;
  // `on` is the card a command was meant for: the card clicked, or the card on screen for any card
  // action pressed while a payback link is saving. It must not then act on another card.
  const dispatch = async (command: Command, on?: string) => {
    const onCard = !["next", "prev", "undo", "close"].includes(command.type);
    const held = onCard && (command.type === "payback" || holding.current);
    waiting.current.push({ command, on: on ?? (held ? tx?.id : undefined) });
    if (draining.current) return;
    draining.current = true;
    try {
      for (let next = waiting.current.shift(); next; next = waiting.current.shift()) {
        await current.current(next.command, next.on);
        await new Promise<void>((resolve) => {
          committed.current = resolve;
          tick((n) => n + 1);
        });
      }
    } finally {
      draining.current = false;
    }
  };

  const confirmsNow = () =>
    Boolean(
      item &&
        tx &&
        !holding.current &&
        !saves.earlierSave(visit, tx.id) &&
        patchFor({ type: "confirm" }, item, tx),
    );

  const categories: Category[] = snapshot.categories;
  return {
    items,
    live,
    done,
    cursor,
    item,
    tx,
    mode,
    categories,
    error,
    depth: session.undos.length + (saves.earlierLink(visit) ? 1 : 0),
    remaining: needsReviewCount(snapshot),
    dispatch,
    confirmsNow,
    go,
    setCategory,
  };
};
