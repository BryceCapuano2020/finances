import type { Account, Category, Rule, RuleStats, Tag } from "@finances/core";
import { ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { dropIndex, groupRules, numberRules } from "../../lib/ruleView.ts";
import { RuleRow } from "./RuleRow.tsx";

interface Props {
  rules: Rule[];
  stats: Map<string, RuleStats>;
  openId: string | null;
  reveal: string | null;
  editor: ReactNode;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  onOpen: (id: string) => void;
  onMove: (id: string, to: number, label: number) => void;
  onCleanUp: (unused: Rule[]) => void;
}

export const RulesTable = (p: Props) => {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [unusedOpen, setUnusedOpen] = useState(false);
  const refocus = useRef<string | null>(null);
  const groups = groupRules(p.rules, p.stats);
  const { main, unused } = groups;
  const numbers = numberRules(groups);
  const unusedIds = unused.map((r) => r.id).join();

  useEffect(() => {
    if (p.openId && unusedIds.split(",").includes(p.openId)) setUnusedOpen(true);
  }, [p.openId, unusedIds]);

  useEffect(() => {
    if (!p.reveal || !unusedIds.split(",").includes(p.reveal)) return;
    setUnusedOpen(true);
    document.querySelector(`[data-rule="${p.reveal}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [p.reveal, unusedIds]);

  useEffect(() => {
    if (!refocus.current) return;
    document.querySelector<HTMLElement>(`[data-rule="${refocus.current}"] .rule-handle`)?.focus();
    refocus.current = null;
  });

  const endDrag = () => {
    setDragId(null);
    setOverId(null);
  };

  const row = (rule: Rule, group: Rule[], offset: number) => {
    const stats = p.stats.get(rule.id);
    if (!stats) return null;
    const at = (id: string) => p.rules.findIndex((r) => r.id === id);
    return (
      <div key={rule.id}>
        <RuleRow
          rule={rule}
          stats={stats}
          number={numbers.get(rule.id) ?? 0}
          numberOf={(id) => numbers.get(id) ?? 0}
          selected={p.openId === rule.id}
          dropTarget={overId === rule.id && dragId !== rule.id}
          accounts={p.accounts}
          categories={p.categories}
          tags={p.tags}
          onOpen={() => p.onOpen(rule.id)}
          onNudge={(direction) => {
            const neighbor = group[group.indexOf(rule) + direction];
            if (!neighbor) return;
            refocus.current = rule.id;
            p.onMove(rule.id, at(neighbor.id), numbers.get(neighbor.id) ?? 0);
          }}
          onDragStart={() => setDragId(rule.id)}
          onDragOver={() => group.some((r) => r.id === dragId) && setOverId(rule.id)}
          onDrop={() => {
            if (dragId && dragId !== rule.id && group.some((r) => r.id === dragId)) {
              const rest = group.filter((r) => r.id !== dragId);
              p.onMove(dragId, dropIndex(at(dragId), at(rule.id)), offset + rest.indexOf(rule) + 1);
            }
            endDrag();
          }}
          onDragEnd={endDrag}
        />
        {p.openId === rule.id ? p.editor : null}
      </div>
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
      {p.openId === "new" ? p.editor : null}
      <div className="rules-main">{main.map((r) => row(r, main, 0))}</div>
      {unused.length ? (
        <details
          className="rules-unused"
          open={unusedOpen}
          onToggle={(e) => setUnusedOpen(e.currentTarget.open)}
        >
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
          {unused.map((r) => row(r, unused, main.length))}
        </details>
      ) : null}
    </div>
  );
};
