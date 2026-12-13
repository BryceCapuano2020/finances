import type { Category, Rule } from "@finances/core";
import { useMemo, useRef, useState } from "react";
import { deleteJson, postJson } from "../../api.ts";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { deleteRule, saveRule } from "../../lib/edits.ts";
import { needsReviewCount } from "../../lib/reviewCount.ts";
import { ruleFromTransaction, ruleMatches } from "../../lib/rules.ts";
import type { TxPatch } from "../../lib/transactionPatch.ts";
import { type ReviewItem, type ReviewTransaction, reviewQueue } from "./contract.ts";
import { coveringRule } from "./covered.ts";
import { nextCursor } from "./cursor.ts";
import type { Command, Mode } from "./keys.ts";
import { inverse, type ReviewPatch } from "./undo.ts";

interface Undo {
  index: number;
  run: () => Promise<unknown>;
}

interface Applied {
  message: string;
  extraUndo?: (() => Promise<unknown>) | undefined;
  also?: { index: number; tx: ReviewTransaction }[];
}

export const useReview = () => {
  const { snapshot, demo, patchTransaction, editSnapshot } = useData();
  const toast = useToast();
  const [error, run] = useAction();
  const [items] = useState<ReviewItem[]>(() => reviewQueue(snapshot));
  const [cursor, setCursor] = useState<number | null>(items.length ? 0 : null);
  const [mode, setMode] = useState<Mode>("card");
  const [depth, setDepth] = useState(0);
  const undos = useRef<Undo[]>([]);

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
      setDepth(undos.current.length);
      await entry.run();
      go(entry.index);
    });

  const apply = (index: number, patch: ReviewPatch, applied: Applied) =>
    run(async () => {
      const target = live[index];
      if (!target) return;
      const targets = [{ index, tx: target }, ...(applied.also ?? [])];
      const befores = targets.map((t) => ({ id: t.tx.id, before: inverse(t.tx, patch) }));
      for (const t of targets) await patchTransaction(t.tx.id, patch as TxPatch);
      const entry: Undo = {
        index,
        run: async () => {
          for (const b of befores) await patchTransaction(b.id, b.before as TxPatch);
          await applied.extraUndo?.();
        },
      };
      undos.current.push(entry);
      setDepth(undos.current.length);
      toast.show(applied.message, { label: "Undo", run: () => undoEntry(entry) });
      const closed = new Set(targets.map((t) => t.index));
      setMode("card");
      setCursor(
        nextCursor(
          done.map((d, i) => d || closed.has(i)),
          index,
        ),
      );
    });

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

  const setCategory = (categoryId: string) =>
    cursor !== null && apply(cursor, { categoryId, reviewed: true }, { message: "Category set" });

  const rule = async () => {
    if (cursor === null || !tx || item?.kind !== "review") return;
    const categoryId = tx.categoryId;
    if (!categoryId) return setMode("picker");
    return run(async () => {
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
        ? `Rule saved${also.length ? `. ${also.length} updated` : ""}`
        : "Confirmed";
      await apply(cursor, { categoryId, reviewed: true }, { message, extraUndo: made?.drop, also });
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
        return apply(cursor, { countAsSpending: true, reviewed: true }, { message: "Confirmed" });
      if (!tx.categoryId) return setMode("picker");
      return apply(cursor, { reviewed: true }, { message: "Confirmed" });
    }
    if (command.type === "exclude")
      return apply(cursor, { countAsSpending: false, reviewed: true }, { message: "Excluded" });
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
