import { analyzeRules } from "@finances/core";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "../components/Button.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { RuleEditor } from "./rules/RuleEditor.tsx";
import { RulesTable } from "./rules/RulesTable.tsx";
import { useRuleActions } from "./rules/useRuleActions.ts";

const NEW = "new";

export const Rules = () => {
  const { snapshot } = useData();
  const actions = useRuleActions();
  const [editing, setEditing] = useState<string | null>(null);
  const stats = useMemo(
    () => new Map(analyzeRules(snapshot.rules, snapshot.transactions).map((s) => [s.id, s])),
    [snapshot.rules, snapshot.transactions],
  );
  const rule = snapshot.rules.find((r) => r.id === editing) ?? null;
  const open = editing === NEW || rule !== null;

  return (
    <>
      <PageHead title="Rules">
        <Button variant="primary" onClick={() => setEditing(NEW)}>
          <Plus size={16} strokeWidth={1.75} />
          New rule
        </Button>
      </PageHead>
      <ErrorText message={actions.error} />
      <section className={`card rules-stage${open ? " open" : ""}`} aria-label="Rules">
        <RulesTable
          rules={snapshot.rules}
          stats={stats}
          selectedId={rule?.id ?? null}
          accounts={snapshot.accounts}
          categories={snapshot.categories}
          tags={snapshot.tags ?? []}
          onOpen={setEditing}
          onDelete={(r) => {
            if (r.id === editing) setEditing(null);
            actions.removeOne(r);
          }}
          onMove={actions.move}
          onCleanUp={actions.cleanUp}
        />
        {open ? (
          <RuleEditor
            key={editing}
            rule={rule}
            accounts={snapshot.accounts}
            categories={snapshot.categories}
            tags={snapshot.tags ?? []}
            transactions={snapshot.transactions}
            onSave={(body) => (rule ? actions.update(rule.id, body) : actions.create(body))}
            onDelete={() => {
              if (rule) actions.removeOne(rule);
              setEditing(null);
            }}
            onClose={() => setEditing(null)}
          />
        ) : null}
      </section>
    </>
  );
};
