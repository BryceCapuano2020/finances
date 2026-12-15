import {
  Check,
  ChevronDown,
  CircleCheck,
  CreditCard,
  Landmark,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { Chip, type ChipTone } from "../../components/Chip.tsx";
import { formatDollars } from "../../lib/format.ts";
import {
  type ReviewAccount as Account,
  type AccountTag,
  accountTag,
  optionsFor,
  rowTotal,
  TAG_LABELS,
} from "../../lib/plaidReview.ts";
import { LikelyTable, UnmatchedTable } from "./ReviewTables.tsx";

const TAG_TONES: Record<AccountTag, ChipTone> = {
  sure: "pos",
  new: "accent",
  picked: "accent",
  pick: "caution",
};

const icon = (type: string) =>
  type === "credit" ? CreditCard : type === "investment" ? TrendingUp : Landmark;

const Figure = ({ label, value }: { label: string; value: number }) => (
  <div className="px-fig">
    <div className="px-label">{label}</div>
    <div className="v">{value}</div>
  </div>
);

const Balance = ({ account }: { account: Account }) => {
  const off = account.tieOut?.ties === false ? account.tieOut.difference_cents : 0;
  return (
    <div className="px-fig bal">
      <div className="px-label">Balance</div>
      <div className="v sm">
        {off === 0 ? (
          <Chip tone="pos">
            <Check aria-hidden="true" strokeWidth={2} />
            Ties
          </Chip>
        ) : (
          <Chip tone="caution">
            <TriangleAlert aria-hidden="true" strokeWidth={2} />
            Off by {formatDollars(Math.abs(off))}
          </Chip>
        )}
      </div>
    </div>
  );
};

export const ReviewAccount = ({
  account,
  pick,
  accepted,
  nameOf,
  onPick,
  onToggleLikely,
}: {
  account: Account;
  pick: string | null | undefined;
  accepted: ReadonlySet<string>;
  nameOf: (id: string) => string | undefined;
  onPick: (value: string | null) => void;
  onToggleLikely: (plaidId: string) => void;
}) => {
  const Icon = icon(account.type);
  const tag = accountTag(account, pick);
  const options = optionsFor(account, nameOf);
  return (
    <section className="px-acct" aria-label={account.name}>
      <div className="px-ahead">
        <div className="px-ahead-who">
          <span className="px-ico">
            <Icon aria-hidden="true" strokeWidth={2} />
          </span>
          <div>
            <b>{account.name}</b>
            {account.mask ? <span className="px-ahead-mask">Ending {account.mask}</span> : null}
          </div>
        </div>
        <Chip tone={TAG_TONES[tag]}>
          {tag === "pick" ? (
            <TriangleAlert aria-hidden="true" strokeWidth={2} />
          ) : (
            <CircleCheck aria-hidden="true" strokeWidth={2} />
          )}
          {TAG_LABELS[tag]}
        </Chip>
      </div>
      <div className="px-match">
        <div className="px-label">Matches</div>
        <div className="px-opts" role="radiogroup" aria-label={`Match for ${account.name}`}>
          {options.map((o) => {
            const on = pick === o.value;
            return (
              <label key={o.label} className="px-opt">
                <input
                  type="radio"
                  name={`match-${account.plaidAccount}`}
                  checked={on}
                  onChange={() => onPick(o.value)}
                />
                {on ? <Check aria-hidden="true" strokeWidth={2} /> : null}
                {o.label}
              </label>
            );
          })}
        </div>
      </div>
      <div className="px-figs">
        <Figure label="Sure matches" value={account.adopted.sure} />
        <Figure label="Likely matches" value={account.adopted.likely.length} />
        <Figure label="Unmatched ledger" value={account.unmatched.monarch} />
        <Figure label="Unmatched bank" value={account.unmatched.plaid} />
        <Figure label="New history" value={account.newHistory} />
        {account.tieOut ? <Balance account={account} /> : null}
      </div>
      {rowTotal(account) > 0 ? (
        <details className="px-details px-rows-det">
          <summary>
            Rows <ChevronDown aria-hidden="true" strokeWidth={2} />
          </summary>
          <LikelyTable
            pairs={account.adopted.likely}
            accepted={accepted}
            onToggle={onToggleLikely}
          />
          <UnmatchedTable title="Only in the ledger" rows={account.unmatched.monarchRows} />
          <UnmatchedTable title="Only at the bank" rows={account.unmatched.plaidRows} />
        </details>
      ) : null}
    </section>
  );
};
