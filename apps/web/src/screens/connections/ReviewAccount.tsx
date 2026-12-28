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
  FIGURE_LABELS,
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
            Agrees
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

type RowsProps = {
  account: Account;
  accepted: ReadonlySet<string>;
  onToggleLikely: (plaidId: string) => void;
};

export const AccountRows = ({ account, accepted, onToggleLikely }: RowsProps) => (
  <>
    {account.figures.length > 0 || account.tieOut ? (
      <div className="px-figs">
        {account.figures.map((f) => (
          <Figure key={f.key} label={FIGURE_LABELS[f.key]} value={f.count} />
        ))}
        {account.tieOut ? <Balance account={account} /> : null}
      </div>
    ) : null}
    {rowTotal(account) > 0 ? (
      <details className="px-details px-rows-det">
        <summary>
          Rows <ChevronDown aria-hidden="true" strokeWidth={2} />
        </summary>
        <LikelyTable pairs={account.adopted.likely} accepted={accepted} onToggle={onToggleLikely} />
        <UnmatchedTable title="Only in Ingot" rows={account.unmatched.monarchRows} />
        <UnmatchedTable title="Only at bank" rows={account.unmatched.plaidRows} />
      </details>
    ) : null}
  </>
);

export const ReviewAccount = ({
  account,
  pick,
  accepted,
  nameOf,
  onPick,
  onToggleLikely,
}: RowsProps & {
  pick: string | null | undefined;
  nameOf: (id: string) => string | undefined;
  onPick: (value: string | null) => void;
}) => {
  const Icon = icon(account.type);
  const tag = accountTag(account, pick);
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
          {optionsFor(account, nameOf).map((o) => {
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
      <AccountRows account={account} accepted={accepted} onToggleLikely={onToggleLikely} />
    </section>
  );
};
