import { type Category, formatCents } from "@finances/core";
import { Undo2, Users } from "lucide-react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { longDay } from "../../lib/dates.ts";
import { initials } from "../../lib/merchant.ts";
import type { ReviewItem, ReviewTransaction } from "./contract.ts";
import type { Command } from "./keys.ts";

export const Key = ({ children }: { children: string }) => (
  <span className="rv-key" aria-hidden="true">
    {children}
  </span>
);

export const Amount = ({ tx, kind }: { tx: ReviewTransaction; kind: ReviewItem["kind"] }) =>
  kind === "payback" || kind === "refund" ? (
    <span className="num rv-amount pos">+{formatCents(tx.amountCents)}</span>
  ) : (
    <span className="num rv-amount">{formatCents(Math.abs(tx.amountCents))}</span>
  );

export const Avatar = ({
  item,
  category,
}: {
  item: ReviewItem;
  category?: Category | undefined;
}) =>
  item.kind === "payback" || !category ? (
    <span className="rv-avatar" aria-hidden="true">
      {initials(item.transaction.merchant)}
    </span>
  ) : (
    <span className="rv-icon" aria-hidden="true">
      <CategoryIcon name={category.name} group={category.group} size={18} />
    </span>
  );

export const PaybackChip = () => (
  <span className="chip accent rv-chip">
    <Users size={12} strokeWidth={1.75} aria-hidden="true" />
    Payback
  </span>
);

export const RefundChip = () => (
  <span className="chip accent rv-chip">
    <Undo2 size={12} strokeWidth={1.75} aria-hidden="true" />
    Refund
  </span>
);

interface Props {
  item: ReviewItem;
  tx: ReviewTransaction;
  account: string;
  category: Category | undefined;
  suggested: Category[];
  onCommand: (command: Command) => void;
}

const ACTIONS: { key: string; label: string; type: Command["type"]; only?: ReviewItem["kind"] }[] =
  [
    { key: "E", label: "Confirm", type: "confirm" },
    { key: "R", label: "Rule", type: "rule", only: "review" },
    { key: "P", label: "Payback", type: "payback", only: "payback" },
    { key: "X", label: "Exclude", type: "exclude" },
  ];

export const Card = ({ item, tx, account, category, suggested, onCommand }: Props) => {
  const filled = tx.categoryId ?? item.suggestions[0];
  return (
    <section className="rv-card" aria-label="Transaction">
      <div className="rv-main">
        <span
          className={item.kind === "payback" ? "rv-avatar big" : "rv-icon big"}
          aria-hidden="true"
        >
          {item.kind === "payback" || !category ? (
            initials(tx.merchant)
          ) : (
            <CategoryIcon name={category.name} group={category.group} size={28} />
          )}
        </span>
        <div className="rv-who">
          <h2>{tx.merchant}</h2>
          <div className="muted small">
            {longDay(tx.date)}
            <span className="rv-gap" />
            {account}
          </div>
        </div>
        <Amount tx={tx} kind={item.kind} />
      </div>
      {item.kind === "review" ? (
        <fieldset className="rv-row" aria-label="Category">
          {suggested.map((c, i) => (
            <button
              key={c.id}
              type="button"
              className={c.id === filled ? "rv-pick on" : "rv-pick"}
              aria-pressed={c.id === filled}
              onClick={() => onCommand({ type: "pick", index: i })}
            >
              <Key>{String(i + 1)}</Key>
              {c.name}
            </button>
          ))}
          <button type="button" className="rv-pick" onClick={() => onCommand({ type: "other" })}>
            <Key>/</Key>
            Other
          </button>
        </fieldset>
      ) : null}
      <div className="rv-row">
        {ACTIONS.filter((a) => !a.only || a.only === item.kind).map((a) => (
          <button
            key={a.type}
            type="button"
            className="rv-action"
            onClick={() => onCommand({ type: a.type } as Command)}
          >
            <Key>{a.key}</Key>
            {a.label}
          </button>
        ))}
      </div>
    </section>
  );
};
