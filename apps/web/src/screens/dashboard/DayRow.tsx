import { type Category, neverPostedIds } from "@finances/core";
import { dayRowAmount } from "@finances/views/overview/day";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { useData } from "../../data.tsx";
import { shownFormat } from "../../lib/format.ts";
import { coreSnapshot, type Transaction } from "../../lib/merchant.ts";
import { TxIcon, TxTitle } from "../transactions/TxTitle.tsx";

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
  const amount = dayRowAmount(shownFormat(), tx, category, cents);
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
