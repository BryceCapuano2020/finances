import type { Category } from "@finances/core";
import { Undo2 } from "lucide-react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { longDay } from "../../lib/dates.ts";
import { formatCents } from "../../lib/format.ts";
import { initials } from "../../lib/merchant.ts";
import { plannedLabel } from "../../lib/moneyInput.ts";
import { TxIcon, TxTitle, useRowTitle } from "../transactions/TxTitle.tsx";
import type { ReviewItem, ReviewTransaction } from "./contract.ts";
import type { Command } from "./keys.ts";

export const Key = ({ children }: { children: string }) => (
  <span className="rv-key" aria-hidden="true">
    {children}
  </span>
);

export const Amount = ({ tx }: { tx: ReviewTransaction }) =>
  tx.amountCents > 0 ? (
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
}) => {
  const { title } = useRowTitle(item.transaction);
  return (
    <span className="rv-icon" aria-hidden="true">
      <TxIcon
        tx={item.transaction}
        size={18}
        fallback={
          !category ? (
            initials(title)
          ) : (
            <CategoryIcon name={category.name} group={category.group} size={18} />
          )
        }
      />
    </span>
  );
};

export const RefundChip = () => (
  <span className="chip accent rv-chip">
    <Undo2 size={12} strokeWidth={1.75} aria-hidden="true" />
    Refund
  </span>
);

interface Props {
  item: ReviewItem;
  paidBack: number | null;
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
    { key: "X", label: "Exclude", type: "exclude" },
  ];

export const Card = ({ item, paidBack, tx, account, category, suggested, onCommand }: Props) => {
  const { title } = useRowTitle(tx);
  const extra = category && !suggested.some((c) => c.id === category.id) ? category : undefined;
  return (
    <section className="rv-card" aria-label="Transaction" data-tx-editor>
      <div className="rv-main">
        <span className="rv-icon big" aria-hidden="true">
          <TxIcon
            tx={tx}
            size={36}
            fallback={
              !category ? (
                initials(title)
              ) : (
                <CategoryIcon name={category.name} group={category.group} size={28} />
              )
            }
          />
        </span>
        <div className="rv-who">
          <TxTitle tx={tx} heading />
          <div className="muted small">
            {longDay(tx.date)}
            <span className="rv-gap" />
            <span className="rv-account">{account}</span>
          </div>
          {item.kind === "refund" || paidBack !== null ? (
            <div className="rv-chips">
              {item.kind === "refund" ? <RefundChip /> : null}
              {paidBack !== null ? (
                <span className="chip rv-chip">Paid back {plannedLabel(paidBack)}</span>
              ) : null}
            </div>
          ) : null}
        </div>
        <Amount tx={tx} />
        <div className="rv-inline">
          {ACTIONS.map((a) =>
            a.only && a.only !== item.kind ? (
              <span key={a.type} className="rv-action vacant" aria-hidden="true">
                <Key>{a.key}</Key>
                {a.label}
              </span>
            ) : (
              <button
                key={a.type}
                type="button"
                className="rv-action"
                onClick={() => onCommand({ type: a.type } as Command)}
              >
                <Key>{a.key}</Key>
                {a.label}
              </button>
            ),
          )}
        </div>
      </div>
      {item.kind === "review" ? (
        <fieldset className="rv-row" aria-label="Category">
          {suggested.map((c, i) => (
            <button
              key={c.id}
              type="button"
              className={c.id === tx.categoryId ? "rv-pick on" : "rv-pick"}
              aria-pressed={c.id === tx.categoryId}
              onClick={() => onCommand({ type: "pick", index: i })}
            >
              <Key>{String(i + 1)}</Key>
              {c.name}
            </button>
          ))}
          {extra ? (
            <span className="rv-pick on" aria-current="true">
              {extra.name}
            </span>
          ) : null}
          <button
            type="button"
            className="rv-pick"
            data-other
            onClick={() => onCommand({ type: "other" })}
          >
            <Key>O</Key>
            Other
          </button>
        </fieldset>
      ) : (
        <div className="rv-row vacant" aria-hidden="true" />
      )}
    </section>
  );
};
