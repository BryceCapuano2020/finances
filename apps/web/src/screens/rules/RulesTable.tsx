import type { Account, Category, Rule, RuleStats, Tag } from "@finances/core";
import { ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Reveal } from "../../components/Reveal.tsx";
import { type DropPlace, dropIndex, groupRules, numberRules } from "../../lib/ruleView.ts";
import { RuleRow } from "./RuleRow.tsx";

const heldSpace = (closingId: string, clickedId: string): { id: string; height: number } | null => {
  const closing = document.querySelector(`[data-rule="${closingId}"]`);
  const clicked = document.querySelector(`[data-rule="${clickedId}"]`);
  const editor = document.querySelector<HTMLElement>(".rules-editor");
  if (!closing || !clicked || !editor) return null;
  if (!(closing.compareDocumentPosition(clicked) & Node.DOCUMENT_POSITION_FOLLOWING)) return null;
  const style = getComputedStyle(editor);
  const height = editor.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
  return { id: closingId, height };
};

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
  onMove: (id: string, to: number) => void;
  onCleanUp: (unused: Rule[]) => void;
}

export const RulesTable = (p: Props) => {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; place: DropPlace } | null>(null);
  const [unusedOpen, setUnusedOpen] = useState(false);
  const refocus = useRef<string | null>(null);
  const groups = groupRules(p.rules, p.stats);
  const { main, unused } = groups;
  const numbers = numberRules(p.rules);
  const unusedIds = unused.map((r) => r.id).join();
  const [hold, setHold] = useState<{ id: string; height: number } | null>(null);
  const kept = useRef<{ id: string; node: ReactNode } | null>(null);
  if (p.openId && p.editor) kept.current = { id: p.openId, node: p.editor };
  const slot = (id: string) =>
    hold?.id === id && p.openId !== id ? null : (
      <Reveal open={p.openId === id}>
        {p.openId === id ? p.editor : kept.current?.id === id ? kept.current.node : null}
      </Reveal>
    );

  const open = (id: string) => {
    setHold(p.openId && p.openId !== id ? heldSpace(p.openId, id) : null);
    p.onOpen(id);
  };

  useEffect(() => {
    if (!p.openId) setHold(null);
  }, [p.openId]);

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
    setOver(null);
  };

  const row = (rule: Rule, group: Rule[]) => {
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
          dropPlace={over?.id === rule.id && dragId !== rule.id ? over.place : null}
          accounts={p.accounts}
          categories={p.categories}
          tags={p.tags}
          onOpen={() => open(rule.id)}
          onNudge={(direction) => {
            const neighbor = group[group.indexOf(rule) + direction];
            if (!neighbor) return;
            refocus.current = rule.id;
            p.onMove(rule.id, at(neighbor.id));
          }}
          onDragStart={() => setDragId(rule.id)}
          onDragOver={(place) =>
            group.some((r) => r.id === dragId) && setOver({ id: rule.id, place })
          }
          onDrop={() => {
            if (
              dragId &&
              over?.id === rule.id &&
              dragId !== rule.id &&
              group.some((r) => r.id === dragId)
            ) {
              p.onMove(dragId, dropIndex(at(dragId), at(rule.id), over.place));
            }
            endDrag();
          }}
          onDragEnd={endDrag}
        />
        {slot(rule.id)}
        {hold?.id === rule.id && p.openId !== rule.id ? (
          <div aria-hidden="true" style={{ height: hold.height }} />
        ) : null}
      </div>
    );
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: releases the held space when the pointer or keys move on
    <div
      className="rules-table"
      onMouseLeave={() => setHold(null)}
      onKeyDown={() => hold && setHold(null)}
    >
      <div className="rules-grid rules-head">
        <span title="First match wins">Order</span>
        <span>When</span>
        <span>Then</span>
        <span className="num">Matches</span>
      </div>
      {slot("new")}
      <div className="rules-main">{main.map((r) => row(r, main))}</div>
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
                refocus.current = main[0]?.id ?? null;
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
