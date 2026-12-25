import type { Account, Category, Rule, RuleStats, Tag } from "@finances/core";
import { CircleSlash, GripVertical } from "lucide-react";
import type { DragEvent, KeyboardEvent } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { ruleHref } from "../../lib/hashRoute.ts";
import { type DropPlace, thenView, whenView } from "../../lib/ruleView.ts";

export interface RuleRowProps {
  rule: Rule;
  stats: RuleStats;
  number: number;
  numberOf: (id: string) => number;
  selected: boolean;
  dropPlace: DropPlace | null;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  onOpen: () => void;
  onNudge: (direction: -1 | 1) => void;
  onDragStart: () => void;
  onDragOver: (place: DropPlace) => void;
  onDrop: (place: DropPlace) => void;
  onDragEnd: () => void;
}

const statusText = (stats: RuleStats, numberOf: (id: string) => number): string | null => {
  if (stats.duplicateOf) return `Duplicate of ${numberOf(stats.duplicateOf)}`;
  if (stats.blockedBy) return `Blocked by ${numberOf(stats.blockedBy)}`;
  return null;
};

const dropClass = { before: " drop-before", after: " drop-after", none: "" };

const placeOf = (e: DragEvent<HTMLDivElement>): DropPlace => {
  const box = e.currentTarget.getBoundingClientRect();
  return e.clientY < box.top + box.height / 2 ? "before" : "after";
};

export const RuleRow = (p: RuleRowProps) => {
  const { rule, stats, categories } = p;
  const when = whenView(rule, p.accounts);
  const then = thenView(rule, categories, p.tags);
  const status = statusText(stats, p.numberOf);
  const category = categories.find((c) => c.id === then.category?.id);
  const whenTitle = [when.lead, when.main, ...when.extras.map((x) => `and ${x}`)]
    .filter(Boolean)
    .join(" ");
  const thenTitle = [then.category?.name, ...then.notes].filter(Boolean).join(", ");
  const nudge = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    p.onNudge(e.key === "ArrowUp" ? -1 : 1);
  };
  const over = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    p.onDragOver(placeOf(e));
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the row opens the editor; its When cell is the keyboard target
    // biome-ignore lint/a11y/useKeyWithClickEvents: the When cell is a button for the keyboard
    <div
      className={`rules-grid rule-row${p.selected ? " selected" : ""}${dropClass[p.dropPlace ?? "none"]}`}
      data-rule={rule.id}
      draggable
      onClick={p.onOpen}
      onDragStart={p.onDragStart}
      onDragOver={over}
      onDrop={(e) => {
        e.preventDefault();
        p.onDrop(placeOf(e));
      }}
      onDragEnd={p.onDragEnd}
    >
      <div className="rule-order">
        <button
          type="button"
          className="rule-handle"
          aria-label={`Reorder rule ${p.number}`}
          aria-keyshortcuts="ArrowUp ArrowDown"
          title="Drag or use arrow keys"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={nudge}
        >
          <GripVertical size={14} strokeWidth={1.75} />
        </button>
        <span className="num rule-number">{p.number}</span>
      </div>
      <button
        type="button"
        className="rule-when rule-open"
        aria-label={`${whenTitle}, edit rule ${p.number}`}
        title={whenTitle}
      >
        {when.lead ? <span className="rule-muted">{when.lead} </span> : null}
        <span className="rule-main">{when.main}</span>
        {when.extras.map((x) => (
          <span className="rule-muted" key={x}>
            {" "}
            and {x}
          </span>
        ))}
      </button>
      <div className="rule-then" title={thenTitle}>
        {then.category ? (
          <span className="pill">
            <CategoryIcon name={category?.name ?? ""} group={category?.group ?? ""} size={14} />
            {then.category.name}
          </span>
        ) : null}
        {then.notes.map((n) => (
          <span className="rule-note" key={n}>
            {n}
          </span>
        ))}
        {then.none ? <span className="rule-note muted">No actions</span> : null}
      </div>
      <a
        className="rule-matches num"
        href={ruleHref(rule.id)}
        aria-label={`Rule ${p.number} matches, ${status ?? stats.matchIds.length}`}
        onClick={(e) => e.stopPropagation()}
      >
        {stats.unused ? (
          <span
            className="rule-flag"
            title="Matches nothing"
            role="img"
            aria-label="Matches nothing"
          >
            <CircleSlash size={14} strokeWidth={1.75} />
          </span>
        ) : null}
        {status ? (
          <span className="rule-status">{status}</span>
        ) : (
          <span className={stats.matchIds.length ? "" : "muted"}>{stats.matchIds.length}</span>
        )}
      </a>
    </div>
  );
};
