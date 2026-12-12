import type { Category, Rule, Transaction } from "@finances/core";
import { useMemo, useRef, useState } from "react";
import { deleteJson, postJson } from "../../api.ts";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { useEditors } from "../../hooks/useEditors.ts";
import { deleteRule, saveRule } from "../../lib/edits.ts";
import { ruleFromTransaction } from "../../lib/rules.ts";
import type { TxPatch } from "../../lib/transactionPatch.ts";
import {
  createPaybackLink,
  paybackCandidates,
  type ReviewItem,
  type ReviewTransaction,
  reviewQueue,
} from "./contract.ts";
import { nextCursor } from "./cursor.ts";
import type { Command, Mode } from "./keys.ts";
import { inverse, type ReviewPatch } from "./undo.ts";

interface Undo {
  index: number;
  run: () => Promise<unknown>;
}

export const useReview = () => {
  const { snapshot, demo, patchTransaction, editSnapshot } = useData();
  const toast = useToast();
  const editors = useEditors();
  const [error, run] = useAction();
  const [items] = useState<ReviewItem[]>(() => reviewQueue(snapshot));
  const [cursor, setCursor] = useState<number | null>(items.length ? 0 : null);
  const [mode, setMode] = useState<Mode>("card");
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
  const candidates: Transaction[] = useMemo(() => {
    if (!tx || item?.kind !== "payback") return [];
    const suggested = snapshot.transactions.find((t) => t.id === item.link?.chargeId);
    const others = paybackCandidates(snapshot, tx).filter((t) => t.id !== suggested?.id);
    return suggested ? [suggested, ...others] : others;
  }, [snapshot, tx, item]);

  const apply = (index: number, patch: ReviewPatch, extraUndo?: () => Promise<unknown>) =>
    run(async () => {
      const target = live[index];
      if (!target) return;
      const before = inverse(target, patch);
      await patchTransaction(target.id, patch as TxPatch);
      undos.current.push({
        index,
        run: async () => {
          await patchTransaction(target.id, before as TxPatch);
          await extraUndo?.();
        },
      });
      setMode("card");
      setCursor(
        nextCursor(
          done.map((d, i) => d || i === index),
          index,
        ),
      );
    });

  const createRule = async (target: ReviewTransaction, categoryId: string) => {
    const exists = snapshot.rules.some(
      (r) =>
        r.criteria.merchant?.value === target.merchant && r.actions.setCategoryId === categoryId,
    );
    if (exists) return undefined;
    const body = ruleFromTransaction(target, categoryId);
    const rule: Rule = demo
      ? { id: `local-${Date.now()}`, ...body }
      : await postJson<Rule>("/api/rules", body);
    await editSnapshot(
      (s) => saveRule(s, rule),
      async () => {},
    );
    toast.show("Rule saved");
    return () =>
      editSnapshot(
        (s) => deleteRule(s, rule.id),
        () => (demo ? Promise.resolve() : deleteJson(`/api/rules/${rule.id}`)),
      );
  };

  const go = (index: number) => {
    setCursor(index);
    setMode("card");
  };
  const move = (step: 1 | -1) => {
    if (cursor === null) return;
    const to = cursor + step;
    if (to >= 0 && to < items.length) go(to);
  };
  const undo = () =>
    run(async () => {
      const last = undos.current.pop();
      if (!last) return;
      await last.run();
      go(last.index);
    });

  const setCategory = (categoryId: string) =>
    cursor !== null && apply(cursor, { categoryId, reviewed: true });

  const rule = async () => {
    if (cursor === null || !tx || item?.kind !== "review") return;
    const categoryId = tx.categoryId ?? item.suggestions[0];
    if (!categoryId) return setMode("picker");
    return run(async () => {
      const dropRule = await createRule(tx, categoryId);
      await apply(cursor, { categoryId, reviewed: true }, dropRule);
    });
  };

  const link = (index: number, current: ReviewItem, pick: number) => {
    const charge = candidates[pick];
    if (!charge || !tx) return;
    const suggested = current.link?.chargeId === charge.id ? current.link : undefined;
    return run(async () => {
      let linkId = suggested?.id ?? "";
      if (suggested) await editors.confirmPayback(suggested.id);
      else {
        const created = demo
          ? { id: `local-${Date.now()}`, chargeId: charge.id, paybackId: tx.id, confirmed: true }
          : await createPaybackLink(charge.id, tx.id);
        linkId = created.id;
        await editSnapshot(
          (s) => ({ ...s, paybackLinks: [...(s.paybackLinks ?? []), created] }),
          async () => {},
        );
      }
      await apply(index, { reviewed: true }, () => editors.dismissPayback(linkId));
    });
  };

  const noMatch = (index: number, current: ReviewItem) =>
    run(async () => {
      if (current.link) await editors.dismissPayback(current.link.id);
      await apply(index, { reviewed: true });
    });

  const dispatch = (command: Command) => {
    if (command.type === "undo") return undo();
    if (command.type === "close") return setMode("card");
    if (command.type === "next") return move(1);
    if (command.type === "prev") return move(-1);
    if (cursor === null || !item) return;
    if (command.type === "other") return setMode("picker");
    if (command.type === "payback") return item.kind === "payback" ? setMode("payback") : undefined;
    if (command.type === "confirm") {
      if (item.kind === "refund") return apply(cursor, { countAsSpending: true, reviewed: true });
      return item.kind === "payback" && item.link
        ? link(cursor, item, 0)
        : apply(cursor, { reviewed: true });
    }
    if (command.type === "exclude")
      return apply(cursor, { countAsSpending: false, reviewed: true });
    if (command.type === "rule") return rule();
    if (command.type === "noMatch") return noMatch(cursor, item);
    if (command.type === "candidate") return link(cursor, item, command.index);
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
    candidates,
    categories,
    error,
    dispatch,
    go,
    setCategory,
  };
};
