import type { Account, Category, Rule, RuleStats, Tag } from "@finances/core";
import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RuleRow } from "./RuleRow.tsx";

interface Props {
  rules: Rule[];
  stats: Map<string, RuleStats>;
  selectedId: string | null;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  onOpen: (id: string) => void;
  onMove: (id: string, to: number) => void;
  onCleanUp: (unused: Rule[]) => void;
}

export const RulesTable = (p: Props) => {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const refocus = useRef<string | null>(null);
  const isUnused = (r: Rule) => p.stats.get(r.id)?.unused ?? false;
  const unused = p.rules.filter(isUnused);
  const main = p.rules.filter((r) => !isUnused(r));

  useEffect(() => {
    if (!refocus.current) return;
    document.querySelector<HTMLElement>(`[data-rule="${refocus.current}"] .rule-handle`)?.focus();
    refocus.current = null;
  });

  const endDrag = () => {
    setDragId(null);
    setOverId(null);
  };

  const row = (rule: Rule, group: Rule[]) => {
    const stats = p.stats.get(rule.id);
    if (!stats) return null;
    return (
      <RuleRow
        key={rule.id}
        rule={rule}
        stats={stats}
        number={p.rules.indexOf(rule) + 1}
        numberOf={(id) => p.rules.findIndex((r) => r.id === id) + 1}
        selected={p.selectedId === rule.id}
        dropTarget={overId === rule.id && dragId !== rule.id}
        accounts={p.accounts}
        categories={p.categories}
        tags={p.tags}
        onOpen={() => p.onOpen(rule.id)}
        onNudge={(direction) => {
          const neighbor = group[group.indexOf(rule) + direction];
          if (!neighbor) return;
          refocus.current = rule.id;
          p.onMove(rule.id, p.rules.indexOf(neighbor));
        }}
        onDragStart={() => setDragId(rule.id)}
        onDragOver={() => setOverId(rule.id)}
        onDrop={() => {
          if (dragId && dragId !== rule.id) p.onMove(dragId, p.rules.indexOf(rule));
          endDrag();
        }}
        onDragEnd={endDrag}
      />
    );
  };

  return (
    <div className="rules-table">
      <div className="rules-grid rules-head">
        <span title="First match wins">Order</span>
        <span>When</span>
        <span>Then</span>
        <span className="num">Matches</span>
      </div>
      <div className="rules-main">{main.map((r) => row(r, main))}</div>
      {unused.length ? (
        <details className="rules-unused">
          <summary>
            <ChevronRight className="rules-chevron" size={16} strokeWidth={1.75} />
            <h2>Unused {unused.length}</h2>
            <button
              type="button"
              className="btn"
              onClick={(e) => {
                e.preventDefault();
                p.onCleanUp(unused);
              }}
            >
              Clean up
            </button>
          </summary>
          {unused.map((r) => row(r, unused))}
        </details>
      ) : null}
    </div>
  );
};
