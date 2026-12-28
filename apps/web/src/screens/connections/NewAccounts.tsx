import { TriangleAlert } from "lucide-react";
import { Chip } from "../../components/Chip.tsx";
import { Select } from "../../components/Select.tsx";
import { formatDollars } from "../../lib/format.ts";
import type { replaceRows } from "../../lib/plaidReview.ts";
import { AccountRows } from "./ReviewAccount.tsx";

export const NewAccounts = ({
  rows,
  accepted,
  onReplace,
  onToggleLikely,
}: {
  rows: ReturnType<typeof replaceRows>;
  accepted: ReadonlySet<string>;
  onReplace: (account: string, value: string) => void;
  onToggleLikely: (plaidId: string) => void;
}) => (
  <div className="px-news">
    <div className="px-new px-new-head" aria-hidden="true">
      <span>New account</span>
      <span>Balance</span>
      <span>Replaces</span>
    </div>
    {rows.map(({ account, waits, matched, value, options }) => (
      <section key={account.plaidAccount} className="px-new" aria-label={account.name}>
        <div className="px-new-name">
          <b>{account.name}</b>
          {account.mask ? <span className="px-ahead-mask">Ending {account.mask}</span> : null}
          {matched ? <Chip tone="accent">Matched</Chip> : null}
        </div>
        <span className="px-amt">
          {typeof account.cents === "number" ? formatDollars(account.cents) : ""}
        </span>
        {waits ? (
          <div className="px-replaces">
            <Chip tone="caution">
              <TriangleAlert aria-hidden="true" strokeWidth={2} />
              Waiting for the bank
            </Chip>
          </div>
        ) : (
          <Select
            className="px-replaces"
            label={
              <>
                Replaces
                <span className="sr">
                  {" "}
                  for {account.name} {account.mask}
                </span>
              </>
            }
            value={value}
            options={options.map((o) => ({
              value: o.value,
              label: o.label,
              ...(typeof o.cents === "number" && { hint: formatDollars(o.cents) }),
            }))}
            onChange={(next) => onReplace(account.plaidAccount, next)}
          />
        )}
        <div className="px-new-rows">
          <AccountRows account={account} accepted={accepted} onToggleLikely={onToggleLikely} />
        </div>
      </section>
    ))}
  </div>
);
