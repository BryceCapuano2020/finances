import type { Account, Category, Rule, RuleStats, Tag } from "@finances/core";
import { GripVertical, X } from "lucide-react";
import type { DragEvent, KeyboardEvent } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { Chip } from "../../components/Chip.tsx";
import { shortDate } from "../../lib/dates.ts";
import { thenParts, whenParts } from "../../lib/ruleView.ts";

export interface RuleRowProps {
  rule: Rule;
  stats: RuleStats;
  number: number;
  selected: boolean;
  dropTarget: boolean;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  onOpen: () => void;
  onDelete: () => void;
  onNudge: (direction: -1 | 1) => void;
  onDragStart: () => void;
  onDragOver: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

export const RuleRow = (p: RuleRowProps) => {
  const { rule, stats, categories } = p;
  const matches = stats.matchIds.length;
  const nudge = (e: KeyboardEvent) => {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    p.onNudge(e.key === "ArrowUp" ? -1 : 1);
  };
  const over = (e: DragEvent) => {
    e.preventDefault();
    p.onDragOver();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the row opens the editor; its When cell is the keyboard target
    // biome-ignore lint/a11y/useKeyWithClickEvents: the When cell is a button for the keyboard
    <div
      className={`rules-grid rule-row${p.selected ? " selected" : ""}${p.dropTarget ? " drop" : ""}`}
      data-rule={rule.id}
      draggable
      onClick={p.onOpen}
      onDragStart={p.onDragStart}
      onDragOver={over}
      onDrop={(e) => {
        e.preventDefault();
        p.onDrop();
      }}
      onDragEnd={p.onDragEnd}
    >
      <div className="rule-order">
        <button
          type="button"
          className="rule-handle"
          aria-label={`Reorder rule ${p.number}`}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={nudge}
        >
          <GripVertical size={16} strokeWidth={1.75} />
        </button>
        <span className="num">{p.number}</span>
      </div>
      <button type="button" className="rule-when rule-open" aria-label={`Edit rule ${p.number}`}>
        {whenParts(rule, p.accounts).map((part, i) => (
          <span className="rule-part" key={part.label}>
            {i ? <span className="rule-op">and</span> : null}
            <span className="rule-op">{part.label}</span>
            {part.value ? <span className="pill">{part.value}</span> : null}
          </span>
        ))}
      </button>
      <div className="rule-then">
        {thenParts(rule, categories, p.tags).map((part) =>
          part.kind === "category" ? (
            <span className="pill" key={part.label}>
              <CategoryIcon
                name={categories.find((c) => c.id === part.categoryId)?.name ?? ""}
                group={categories.find((c) => c.id === part.categoryId)?.group ?? ""}
                size={14}
              />
              {part.label}
            </span>
          ) : (
            <span className="rule-part" key={part.label + part.value}>
              <span className="rule-op">{part.label}</span>
              {part.value ? <span className="pill">{part.value}</span> : null}
            </span>
          ),
        )}
        {stats.duplicateOf ? <Chip tone="caution">Duplicate</Chip> : null}
        {stats.blockedBy ? <Chip tone="caution">Blocked by a rule above</Chip> : null}
      </div>
      <div className="rule-matches num">
        {matches ? (
          <button
            type="button"
            className="rule-count"
            onClick={(e) => {
              e.stopPropagation();
              p.onOpen();
            }}
          >
            {matches}
          </button>
        ) : (
          <span className="muted">0</span>
        )}
      </div>
      <div className="rule-last num muted">{stats.lastDate ? shortDate(stats.lastDate) : ""}</div>
      <div>
        <button
          type="button"
          className="rule-del"
          aria-label={`Delete rule ${p.number}`}
          onClick={(e) => {
            e.stopPropagation();
            p.onDelete();
          }}
        >
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
};
