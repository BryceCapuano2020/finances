import { analyzeRules } from "@finances/core";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../components/Button.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { coreTransactions } from "../lib/merchant.ts";
import { draftFromRule, emptyDraft, type RuleDraft } from "../lib/ruleDraft.ts";
import { setParams, useLocation } from "../router.ts";
import { RuleEditor } from "./rules/RuleEditor.tsx";
import { RulesTable } from "./rules/RulesTable.tsx";
import { useRuleActions } from "./rules/useRuleActions.ts";

const NEW = "new";

export const Rules = () => {
  const { snapshot } = useData();
  const actions = useRuleActions();
  const { params } = useLocation();
  const editing = params.get("rule");
  const drafts = useRef(new Map<string, RuleDraft>());
  const returnFocus = useRef<string | null>(null);
  const [reveal, setReveal] = useState<string | null>(null);
  const [, rerender] = useState(0);
  const stats = useMemo(
    () =>
      new Map(
        analyzeRules(snapshot.rules, coreTransactions(snapshot.transactions)).map((s) => [s.id, s]),
      ),
    [snapshot.rules, snapshot.transactions],
  );
  const rule = snapshot.rules.find((r) => r.id === editing) ?? null;
  const open = editing === NEW || rule !== null;

  const choose = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("rule", id);
    else next.delete("rule");
    setParams(next, id ? "push" : "replace");
  };
  const close = () => {
    if (editing) drafts.current.delete(editing);
    returnFocus.current = rule?.id ?? NEW;
    choose(null);
  };

  useEffect(() => {
    if (open || !returnFocus.current) return;
    const row = document.querySelector<HTMLElement>(
      `[data-rule="${returnFocus.current}"] .rule-open`,
    );
    (row ?? document.querySelector<HTMLElement>("[data-new-rule]"))?.focus();
    returnFocus.current = null;
  }, [open]);

  const current: RuleDraft =
    (editing ? drafts.current.get(editing) : undefined) ??
    (rule ? draftFromRule(rule) : emptyDraft());

  return (
    <>
      <PageHead title="Rules">
        <Button variant="primary" data-new-rule onClick={() => choose(NEW)}>
          <Plus size={16} strokeWidth={1.75} />
          New rule
        </Button>
      </PageHead>
      <ErrorText message={actions.error} />
      <section className="card rules-stage" aria-label="Rules">
        <RulesTable
          rules={snapshot.rules}
          stats={stats}
          openId={open ? editing : null}
          reveal={reveal}
          accounts={snapshot.accounts}
          categories={snapshot.categories}
          tags={snapshot.tags ?? []}
          onOpen={choose}
          onMove={actions.move}
          onCleanUp={(unused) => {
            choose(null);
            actions.cleanUp(unused);
          }}
          editor={
            open && editing ? (
              <RuleEditor
                key={editing}
                rule={rule}
                draft={current}
                rules={snapshot.rules}
                accounts={snapshot.accounts}
                categories={snapshot.categories}
                tags={snapshot.tags ?? []}
                transactions={snapshot.transactions}
                onDraft={(d) => {
                  drafts.current.set(editing, d);
                  rerender((n) => n + 1);
                }}
                onSave={(body) =>
                  rule ? actions.update(rule.id, body) : actions.create(body, setReveal)
                }
                onDelete={() => {
                  if (rule) actions.removeOne(rule);
                  close();
                }}
                onClose={close}
              />
            ) : null
          }
        />
      </section>
    </>
  );
};
