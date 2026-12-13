import { type Category, formatSigned, type Rule } from "@finances/core";
import { useMemo, useRef, useState } from "react";
import { deleteJson, postJson } from "../../api.ts";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { deleteRule, saveRule } from "../../lib/edits.ts";
import { displayName } from "../../lib/merchant.ts";
import { needsReviewCount } from "../../lib/reviewCount.ts";
import { ruleFromTransaction, ruleMatches } from "../../lib/rules.ts";
import type { TxPatch } from "../../lib/transactionPatch.ts";
import { type ReviewItem, type ReviewTransaction, reviewQueue } from "./contract.ts";
import { coveringRule } from "./covered.ts";
import { nextCursor } from "./cursor.ts";
import type { Command, Mode } from "./keys.ts";
import { returned } from "./returned.ts";
import { inverse, type ReviewPatch } from "./undo.ts";

const QUIET_MS = 400;

interface Undo {
  toastId?: number;
  index: number;
  run: () => Promise<unknown>;
}

interface Applied {
  message: string;
  extraUndo?: (() => Promise<unknown>) | undefined;
  also?: { index: number; tx: ReviewTransaction }[];
}

export const useReview = () => {
  const { snapshot, allAccounts, demo, patchTransaction, editSnapshot } = useData();
  const toast = useToast();
  const [error, run] = useAction();
  const [items, setItems] = useState<ReviewItem[]>(() => reviewQueue(snapshot));
  const [cursor, setCursor] = useState<number | null>(items.length ? 0 : null);
  const [mode, setMode] = useState<Mode>("card");
  const [depth, setDepth] = useState(0);
  const undos = useRef<Undo[]>([]);
  const busy = useRef(false);
  const quietUntil = useRef(0);

  const fresh = useMemo(() => reviewQueue(snapshot), [snapshot]);
  const back = returned(items, fresh);
  if (back.length > 0) {
    setItems([...items, ...back]);
    if (cursor === null) setCursor(items.length);
  }

  const locked = () => busy.current || Date.now() < quietUntil.current;
  const hold = () => {
    busy.current = true;
  };
  const release = () => {
    busy.current = false;
    quietUntil.current = Date.now() + QUIET_MS;
  };
  const nameOf = (t: ReviewTransaction) => displayName(t, allAccounts);

  const live = useMemo(() => {
    const byId = new Map(snapshot.transactions.map((t) => [t.id, t as ReviewTransaction]));
    return items.map((item) => byId.get(item.transaction.id) ?? item.transaction);
  }, [items, snapshot.transactions]);
  const done = live.map((t, i) =>
    items[i]?.kind === "refund" ? t.countAsSpending !== undefined : t.reviewed,
  );
  const item = cursor === null ? null : (items[cursor] ?? null);
  const tx = cursor === null ? null : (live[cursor] ?? null);

  const go = (index: number) => {
    setCursor(index);
    setMode("card");
  };

  const undoEntry = (entry: Undo) =>
    run(async () => {
      if (!undos.current.includes(entry)) return;
      undos.current = undos.current.filter((u) => u !== entry);
      if (entry.toastId !== undefined) toast.dismiss(entry.toastId);
      setDepth(undos.current.length);
      await entry.run();
      go(entry.index);
    });

  const apply = (index: number, patch: ReviewPatch, applied: Applied, held = false) => {
    if (!held) {
      if (locked()) return;
      hold();
    }
    return run(async () => {
      const target = live[index];
      if (!target) return release();
      const targets = [{ index, tx: target }, ...(applied.also ?? [])];
      const befores = targets.map((t) => ({ id: t.tx.id, before: inverse(t.tx, patch) }));
      try {
        for (const t of targets) await patchTransaction(t.tx.id, patch as TxPatch);
      } catch (e) {
        release();
        throw e;
      }
      const entry: Undo = {
        index,
        run: async () => {
          for (const b of befores) await patchTransaction(b.id, b.before as TxPatch);
          await applied.extraUndo?.();
        },
      };
      undos.current.push(entry);
      setDepth(undos.current.length);
      entry.toastId = toast.show(applied.message, { label: "Undo", run: () => undoEntry(entry) });
      const closed = new Set(targets.map((t) => t.index));
      setMode("card");
      setCursor(
        nextCursor(
          done.map((d, i) => d || closed.has(i)),
          index,
        ),
      );
      release();
    });
  };

  const createRule = async (target: ReviewTransaction, categoryId: string) => {
    const body = ruleFromTransaction(target, categoryId);
    const rule: Rule = demo
      ? { id: `local-${Date.now()}`, ...body }
      : await postJson<Rule>("/api/rules", body);
    await editSnapshot(
      (s) => saveRule(s, rule),
      async () => {},
    );
    const drop = () =>
      editSnapshot(
        (s) => deleteRule(s, rule.id),
        () => (demo ? Promise.resolve() : deleteJson(`/api/rules/${rule.id}`)),
      );
    return { rule, drop };
  };

  const move = (step: 1 | -1) => {
    if (cursor === null) return step === -1 && items.length ? go(items.length - 1) : undefined;
    const to = cursor + step;
    if (to >= 0 && to < items.length) go(to);
  };
  const undo = () => {
    const last = undos.current.at(-1);
    return last ? undoEntry(last) : undefined;
  };

  const setCategory = (categoryId: string) => {
    const name = snapshot.categories.find((c) => c.id === categoryId)?.name ?? "category";
    return cursor !== null && tx
      ? apply(cursor, { categoryId, reviewed: true }, { message: `${nameOf(tx)} set to ${name}` })
      : undefined;
  };

  const rule = async () => {
    if (cursor === null || !tx || item?.kind !== "review") return;
    const categoryId = tx.categoryId;
    if (!categoryId) return setMode("picker");
    if (locked()) return;
    hold();
    return run(async () => {
      try {
        const covering = coveringRule(snapshot.rules, tx, categoryId);
        const made = covering ? undefined : await createRule(tx, categoryId);
        const matcher = covering ?? made?.rule;
        const also = live.flatMap((t, index) =>
          matcher && index !== cursor && !done[index] && items[index]?.kind === "review"
            ? ruleMatches(matcher, t)
              ? [{ index, tx: t }]
              : []
            : [],
        );
        const message = made
          ? `Rule saved for ${nameOf(tx)}${also.length ? `. ${also.length} updated` : ""}`
          : `Confirmed ${nameOf(tx)}`;
        await apply(
          cursor,
          { categoryId, reviewed: true },
          { message, extraUndo: made?.drop, also },
          true,
        );
      } finally {
        release();
      }
    });
  };

  const dispatch = (command: Command) => {
    if (command.type === "undo") return undo();
    if (command.type === "close") return setMode("card");
    if (command.type === "next") return move(1);
    if (command.type === "prev") return move(-1);
    if (cursor === null || !item || !tx) return;
    if (command.type === "other") return setMode("picker");
    if (command.type === "confirm") {
      if (item.kind === "refund")
        return apply(
          cursor,
          { countAsSpending: true, reviewed: true },
          { message: `Confirmed ${nameOf(tx)}` },
        );
      if (!tx.categoryId) return setMode("picker");
      return apply(cursor, { reviewed: true }, { message: `Confirmed ${nameOf(tx)}` });
    }
    if (command.type === "exclude")
      return apply(
        cursor,
        { countAsSpending: false, reviewed: true },
        {
          message:
            item.kind === "refund"
              ? `Spending ${formatSigned(tx.amountCents)}`
              : `Excluded ${nameOf(tx)}`,
        },
      );
    if (command.type === "rule") return rule();
    const category = item.kind === "review" ? item.suggestions[command.index] : undefined;
    return category ? setCategory(category) : undefined;
  };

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
    depth,
    remaining: needsReviewCount(snapshot),
    dispatch,
    go,
    setCategory,
  };
};
