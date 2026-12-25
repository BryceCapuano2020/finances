import type { Rule } from "@finances/core";
import { useRef } from "react";
import { deleteJson, patchJson, postJson, putJson } from "../../api.ts";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { useToastAfterSave } from "../../hooks/useToastAfterSave.ts";
import { moveRuleTo, reinsertRules, saveRule, setRules } from "../../lib/edits.ts";
import type { Snapshot } from "../../lib/merchant.ts";
import { applyStates, ruleChanges, type TxState, updatedCount } from "../../lib/rules.ts";
import { restoreBody } from "../../lib/ruleView.ts";
import { inBackground } from "../../telemetry/index.ts";

type Body = Omit<Rule, "id">;

const handle = (id: string) => `[data-rule="${id}"] .rule-handle`;
const CLEAN_UP = ".rules-cleanup";
const plural = (n: number) => `${n} unused ${n === 1 ? "rule" : "rules"}`;

export const useRuleActions = () => {
  const { snapshot, demo, editSnapshot, today } = useData();
  const toast = useToast();
  const announce = useToastAfterSave();
  const [error, run] = useAction();
  const latest = useRef(snapshot.rules);
  latest.current = snapshot.rules;
  const latestSnapshot = useRef(snapshot);
  latestSnapshot.current = snapshot;

  const sendOrder = (ids: string[]) =>
    demo ? Promise.resolve() : putJson("/api/rules/order", { ids });

  const move = (id: string, to: number) => {
    const from = latest.current.findIndex((r) => r.id === id);
    if (from < 0 || from === to) return;
    const apply = (index: number) => {
      const next = moveRuleTo({ ...snapshot, rules: latest.current }, id, index).rules;
      const ids = next.map((r) => r.id);
      return run(() =>
        editSnapshot(
          (s) => setRules(s, reinsertRules(s.rules, [], ids)),
          () => sendOrder(ids),
        ),
      );
    };
    apply(to);
    toast.show(`Moved to ${to + 1}`, { label: "Undo", run: () => apply(from), focus: handle(id) });
  };

  const restoredFirst = useRef<string | null>(null);

  const restore = (removed: Rule[], order: string[]) =>
    run(async () => {
      const renamed = new Map<string, string>();
      const restored: Rule[] = [];
      for (const rule of removed) {
        const made = demo ? rule : await postJson<Rule>("/api/rules", restoreBody(rule));
        renamed.set(rule.id, made.id);
        restored.push(made);
      }
      restoredFirst.current = restored[0]?.id ?? null;
      const wanted = order.map((id) => renamed.get(id) ?? id);
      const next = reinsertRules(latest.current, restored, wanted);
      const back = new Set(restored.map((r) => r.id));
      const place = (s: Snapshot) =>
        setRules(
          s,
          reinsertRules(
            s.rules.filter((r) => !back.has(r.id)),
            restored,
            wanted,
          ),
        );
      await editSnapshot(
        (s) => setRules(s, [...s.rules.filter((r) => !back.has(r.id)), ...restored]),
        () => Promise.resolve(),
      );
      await editSnapshot(place, () => sendOrder(next.map((r) => r.id)));
    });

  const remove = (removed: Rule[], message: string, focus: () => string) => {
    restoredFirst.current = null;
    const order = latest.current.map((r) => r.id);
    const gone = new Set(removed.map((r) => r.id));
    latest.current = latest.current.filter((r) => !gone.has(r.id));
    announce(
      () =>
        run(() =>
          editSnapshot(
            (s) =>
              setRules(
                s,
                s.rules.filter((r) => !gone.has(r.id)),
              ),
            () => Promise.all(removed.map((r) => deleteJson(`/api/rules/${r.id}`))),
          ),
        ),
      message,
      { label: "Undo", run: () => restore(removed, order), focus },
    );
  };

  const removeOne = (rule: Rule) =>
    remove([rule], "Rule deleted", () => handle(restoredFirst.current ?? rule.id));
  const cleanUp = (unused: Rule[]) =>
    remove(unused, `Removed ${plural(unused.length)}`, () => CLEAN_UP);

  const restoreStates = (before: TxState[]) =>
    editSnapshot(
      (s) => applyStates(s, before),
      () => postJson("/api/rules/restore", { rows: before }),
    );

  const applyToExisting = async (rules: Rule[], rule: Rule) => {
    if (demo) return ruleChanges(latestSnapshot.current, rules, rule);
    return inBackground(() =>
      postJson<{ before: TxState[]; after: TxState[] }>("/api/rules/apply", {
        today,
        ruleId: rule.id,
      }),
    );
  };

  const saved = async (rules: Rule[], rule: Rule, undoRule: () => Promise<unknown>) => {
    let applied: { before: TxState[]; after: TxState[] };
    try {
      applied = await applyToExisting(rules, rule);
    } catch {
      toast.refuse("Rule saved. Past transactions not updated", {
        label: "Retry",
        run: () => run(() => saved(rules, rule, undoRule)),
        focus: handle(rule.id),
      });
      return;
    }
    const { before, after } = applied;
    if (!after.length) {
      toast.show("Rule saved", {
        label: "Undo",
        run: () => run(undoRule),
        focus: handle(rule.id),
      });
      return;
    }
    await editSnapshot(
      (s) => applyStates(s, after),
      () => Promise.resolve(),
    );
    const updated = updatedCount(latestSnapshot.current, after);
    toast.show(updated ? `Rule saved, ${updated} updated` : "Rule saved", {
      label: "Undo",
      run: () =>
        run(async () => {
          await undoRule();
          await restoreStates(before);
        }),
      focus: handle(rule.id),
    });
  };

  const create = (body: Body, onMade: (id: string) => void) =>
    run(async () => {
      const made = demo
        ? { id: `local-${Date.now()}`, ...body }
        : await postJson<Rule>("/api/rules", body);
      const order = [made.id, ...latest.current.map((r) => r.id)];
      const place = (s: Snapshot) =>
        setRules(
          s,
          reinsertRules(
            s.rules.filter((r) => r.id !== made.id),
            [made],
            order,
          ),
        );
      await editSnapshot(
        (s) => setRules(s, [...s.rules.filter((r) => r.id !== made.id), made]),
        () => Promise.resolve(),
      );
      await editSnapshot(place, () => sendOrder(order));
      onMade(made.id);
      run(() =>
        saved([made, ...latest.current], made, () =>
          editSnapshot(
            (s) =>
              setRules(
                s,
                s.rules.filter((r) => r.id !== made.id),
              ),
            () => deleteJson(`/api/rules/${made.id}`),
          ),
        ),
      );
    });

  const update = (id: string, body: Body) =>
    run(async () => {
      const old = latest.current.find((r) => r.id === id);
      await editSnapshot(
        (s) => saveRule(s, { id, ...body }),
        () => patchJson(`/api/rules/${id}`, body),
      );
      const updated = { id, ...body };
      const rules = latest.current.map((r) => (r.id === id ? updated : r));
      run(() =>
        saved(rules, updated, () =>
          old
            ? editSnapshot(
                (s) => saveRule(s, old),
                () => patchJson(`/api/rules/${id}`, restoreBody(old)),
              )
            : Promise.resolve(),
        ),
      );
    });

  return { error, move, removeOne, cleanUp, create, update };
};
