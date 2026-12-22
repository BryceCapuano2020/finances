import { type Category, neverPostedIds } from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { useData } from "../../data.tsx";
import { formatSigned } from "../../lib/format.ts";
import { coreSnapshot, type Transaction } from "../../lib/merchant.ts";
import { rowTone } from "../../lib/tone.ts";
import { txAmount } from "../../lib/txAmount.ts";
import { TxIcon, TxTitle } from "../transactions/TxTitle.tsx";

const rowAmount = (
  t: Transaction,
  c: Category | undefined,
  cents = t.amountCents,
): { text: string; tone: string } =>
  c?.kind === "transfer"
    ? txAmount(t, c, true)
    : {
        text: formatSigned(cents),
        tone: t.amountCents > 0 ? "pos" : rowTone(c),
      };

/** One transaction row, shared by the day list and Recent. */
export const DayRow = ({
  tx,
  category,
  cents,
  muted = false,
  onOpen,
}: {
  tx: Transaction;
  category: Category | undefined;
  cents?: number | undefined;
  muted?: boolean;
  onOpen: (id: string) => void;
}) => {
  const amount = rowAmount(tx, category, cents);
  const { snapshot } = useData();
  const neverPosted = neverPostedIds(coreSnapshot(snapshot)).has(tx.id);
  return (
    <li>
      <button
        type="button"
        className={`tx-link ${tx.pending ? "pending" : ""} ${muted || neverPosted ? "muted-row" : ""}`}
        data-tx-open
        onClick={() => onOpen(tx.id)}
      >
        <span className="mix-icon">
          <TxIcon
            tx={tx}
            size={20}
            fallback={<CategoryIcon name={category?.name ?? ""} group={category?.group ?? ""} />}
          />
        </span>
        <TxTitle tx={tx} className="grow" />
        {neverPosted ? (
          <span className="tag quiet">Never posted</span>
        ) : tx.pending ? (
          <span className="tag">Pending</span>
        ) : null}
        <span className={`num ${muted || neverPosted ? "muted" : amount.tone}`}>{amount.text}</span>
      </button>
    </li>
  );
};
