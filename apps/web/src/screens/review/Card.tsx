import type { ActionName, Category, IsoDate } from "@finances/core";
import { ArrowRight, ArrowUpRight, Check, Link2, Undo2 } from "lucide-react";
import { type MouseEvent, useEffect, useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { useOpenObject } from "../../hooks/useOpenObject.ts";
import { afterPaint } from "../../lib/afterPaint.ts";
import { longDay } from "../../lib/dates.ts";
import { formatCents, formatNet, formatSigned } from "../../lib/format.ts";
import { initials } from "../../lib/merchant.ts";
import { leaveRef } from "../../lib/motion.ts";
import { action } from "../../telemetry/action.ts";
import { TxIcon, TxName, TxTitle, usePersonTarget, useRowTitle } from "../transactions/TxTitle.tsx";
import type { ReviewItem, ReviewTransaction } from "./contract.ts";
import { type Hint, nextHint } from "./hint.ts";
import type { Command } from "./keys.ts";
import type { SpentPreview } from "./preview.ts";

export const Key = ({ children }: { children: string }) => (
  <span className="rv-key" aria-hidden="true">
    {children}
  </span>
);

export const Amount = ({ tx }: { tx: ReviewTransaction }) =>
  tx.amountCents > 0 ? (
    <span className="num rv-amount pos">{formatSigned(tx.amountCents)}</span>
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
  reviewed: boolean;
  charge: ReviewTransaction | undefined;
  paidBack: number | null;
  tx: ReviewTransaction;
  account: string;
  category: Category | undefined;
  suggested: Category[];
  onCommand: (command: Command, event?: MouseEvent<HTMLElement>) => void;
  previewOf: (command: Command) => SpentPreview | null;
  today: IsoDate;
}

const Effect = ({ effect }: { effect: SpentPreview }) => (
  <span
    ref={leaveRef}
    className="rv-effect num"
    role="tooltip"
    aria-label={`Spent from ${formatNet(effect.from)} to ${formatNet(effect.to)}`}
  >
    {formatNet(effect.from)}
    <ArrowRight size={12} strokeWidth={1.75} aria-hidden="true" />
    {formatNet(effect.to)}
  </span>
);

const ACTIONS: {
  key: string;
  label: string;
  type: Command["type"];
  action: ActionName;
  only?: ReviewItem["kind"][];
}[] = [
  { key: "E", label: "Confirm", type: "confirm", action: "review.confirm" },
  {
    key: "R",
    label: "Rule",
    type: "rule",
    action: "review.create-rule",
    only: ["review", "payback"],
  },
  { key: "X", label: "Exclude", type: "exclude", action: "review.exclude" },
];

interface HintHandlers {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

const Hinted = ({
  hint,
  children,
}: {
  hint: HintHandlers;
  children: (props: HintHandlers) => React.ReactNode;
}) => <span className="rv-hinted">{children(hint)}</span>;

export const Card = ({
  item,
  reviewed,
  charge,
  paidBack,
  tx,
  account,
  category,
  suggested,
  onCommand,
  previewOf,
  today,
}: Props) => {
  const [hint, setHint] = useState<Hint | null>(null);
  const hintFor = (command: Command) => ({
    onPointerEnter: () => setHint((prev) => nextHint(prev, tx.id, command)),
    onPointerLeave: () => setHint(null),
    onFocus: () => setHint((prev) => nextHint(prev, tx.id, command)),
    onBlur: () => setHint(null),
  });
  const { title } = useRowTitle(tx);
  const person = usePersonTarget(tx);
  const openObject = useOpenObject();
  // The spent preview is a few milliseconds of core math. It is worked out after the hover has
  // painted, and dropped if the card changes first, so a click that follows a hover is not queued
  // behind it and the card a click removes never pays for it.
  const [worked, setWorked] = useState<{ hint: Hint; value: SpentPreview | null } | null>(null);
  useEffect(() => {
    if (!hint || hint.txId !== tx.id) return;
    let current = true;
    afterPaint(() => {
      if (current) setWorked({ hint, value: previewOf(hint.command) });
    });
    return () => {
      current = false;
    };
  }, [hint, tx.id, previewOf]);
  const previewed = worked && worked.hint === hint ? worked.value : null;
  const effect = previewed && previewed.from !== previewed.to ? previewed : null;
  const extra = category && !suggested.some((c) => c.id === category.id) ? category : undefined;
  return (
    <section
      className={item.kind === "refund" ? "rv-card compact" : "rv-card"}
      aria-label="Transaction"
      tabIndex={-1}
      data-tx-editor
    >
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
          <div className="rv-name">
            <TxTitle tx={tx} heading />
            {person ? (
              <button
                type="button"
                className="btn ghost icon-only"
                aria-label={`Open ${person.id}`}
                data-open-person
                onClick={() => openObject(person)}
              >
                <ArrowUpRight size={16} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <div className="muted small">
            {longDay(tx.date, today)}
            <span className="rv-gap" />
            <span className="rv-account">{account}</span>
          </div>
          {reviewed ||
          item.kind === "refund" ||
          paidBack !== null ||
          (item.kind === "payback" && charge) ? (
            <div className="rv-chips">
              {reviewed ? (
                <span className="chip rv-chip">
                  <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                  Reviewed
                </span>
              ) : null}
              {item.kind === "refund" ? <RefundChip /> : null}
              {item.kind === "payback" && charge ? (
                <Hinted hint={hintFor({ type: "payback" })}>
                  {(props) => (
                    <button
                      type="button"
                      className="rv-action"
                      data-payback-match
                      onClick={(e) => onCommand({ type: "payback" }, e)}
                      {...props}
                    >
                      <Key>P</Key>
                      <Link2 size={14} strokeWidth={1.75} aria-hidden="true" />
                      <TxName tx={charge} />
                      <span className="num">{formatCents(Math.abs(charge.amountCents))}</span>
                    </button>
                  )}
                </Hinted>
              ) : null}
              {paidBack !== null ? (
                <span className="chip rv-chip">Paid back {formatCents(paidBack)}</span>
              ) : null}
            </div>
          ) : null}
        </div>
        <Amount tx={tx} />
        <div className="rv-inline">
          {ACTIONS.map((a) =>
            a.only && !a.only.includes(item.kind) ? (
              <span key={a.type} className="rv-action vacant" aria-hidden="true">
                <Key>{a.key}</Key>
                {a.label}
              </span>
            ) : (
              <Hinted key={a.type} hint={hintFor({ type: a.type } as Command)}>
                {(props) => (
                  <button
                    type="button"
                    className="rv-action"
                    {...action(a.action)}
                    aria-keyshortcuts={a.key}
                    onClick={(e) => onCommand({ type: a.type } as Command, e)}
                    {...props}
                  >
                    <Key>{a.key}</Key>
                    {a.label}
                  </button>
                )}
              </Hinted>
            ),
          )}
        </div>
      </div>
      {item.kind !== "refund" ? (
        <fieldset className="rv-row" aria-label="Category">
          {suggested.map((c, i) => (
            <Hinted key={c.id} hint={hintFor({ type: "pick", index: i })}>
              {(props) => (
                <button
                  type="button"
                  className={c.id === tx.categoryId ? "rv-pick on" : "rv-pick"}
                  aria-pressed={c.id === tx.categoryId}
                  {...action("review.pick-category")}
                  aria-keyshortcuts={String(i + 1)}
                  onClick={(e) => onCommand({ type: "pick", index: i }, e)}
                  {...props}
                >
                  <Key>{String(i + 1)}</Key>
                  {c.name}
                </button>
              )}
            </Hinted>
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
            onClick={(e) => onCommand({ type: "other" }, e)}
          >
            <Key>O</Key>
            Other
          </button>
        </fieldset>
      ) : null}
      <div className="rv-effect-line">{effect ? <Effect effect={effect} /> : null}</div>
    </section>
  );
};
