import { type DuplicateAccount, type DuplicatePair, selectedDuplicates } from "@finances/core";
import { Merge } from "lucide-react";
import { useCallback, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { PageHead, Stat } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useDuplicates } from "../../hooks/useDuplicates.ts";
import { formatNet, viewOptions } from "../../lib/format.ts";
import { DuplicateRow } from "./DuplicateRow.tsx";
import "./connections.css";

const Accounts = ({
  accounts,
  checked,
  onToggle,
  onToggleAll,
}: {
  accounts: DuplicateAccount[];
  checked: ReadonlySet<string>;
  onToggle: (removeId: string, checked: boolean) => void;
  onToggleAll?: (pairs: DuplicatePair[], checked: boolean) => void;
}) => {
  const { allAccounts } = useData();
  return accounts.map(({ accountId, pairs }) => {
    const name = allAccounts.find((a) => a.id === accountId)?.name ?? "Account";
    return (
      <section key={accountId} aria-label={name}>
        <h3>
          {onToggleAll ? (
            <label>
              <input
                type="checkbox"
                ref={(box) => {
                  if (!box) return;
                  const ticked = pairs.filter((p) => checked.has(p.removeId)).length;
                  box.checked = ticked === pairs.length;
                  box.indeterminate = ticked > 0 && ticked < pairs.length;
                }}
                onChange={(e) => onToggleAll(pairs, e.target.checked)}
              />
              {name}
            </label>
          ) : (
            name
          )}
        </h3>
        <ul>
          {pairs.map((pair) => (
            <DuplicateRow
              key={pair.removeId}
              pair={pair}
              checked={checked.has(pair.removeId)}
              onToggle={onToggle}
            />
          ))}
        </ul>
      </section>
    );
  });
};

export const Duplicates = () => {
  const { view, status, busy, merge, retry } = useDuplicates();
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());
  const toggle = useCallback(
    (id: string, checked: boolean) => setChoices((current) => new Map(current).set(id, checked)),
    [],
  );
  const toggleAll = useCallback(
    (pairs: DuplicatePair[], checked: boolean) =>
      setChoices((current) => {
        const next = new Map(current);
        for (const p of pairs) next.set(p.removeId, checked);
        return next;
      }),
    [],
  );
  const picked = view && selectedDuplicates(view, choices, viewOptions().whole);
  const refs = picked?.refs ?? [];
  const checked = new Set(refs.map((p) => p.removeId));
  const empty = view !== null && view.count === 0 && view.tiedCount === 0;
  return (
    <>
      <PageHead stable title="Duplicates" />
      {status === "failed" ? (
        <div className="empty" role="alert">
          <h2>Can't load</h2>
          <Button variant="primary" onClick={() => void retry()}>
            Retry
          </Button>
        </div>
      ) : null}
      {status === "loading" ? <div className="list-hold" aria-hidden="true" /> : null}
      {empty ? (
        <div className="empty">
          <h2>No duplicates</h2>
          <a className="btn" href="#/settings/connections">
            Connections
          </a>
        </div>
      ) : view ? (
        <div className="dup">
          <div className="dup-bar">
            <Stat label="Selected" value={String(refs.length)} />
            <Stat label="Total" value={formatNet(-(picked?.totalCents ?? 0))} />
            <Button
              variant="primary"
              disabled={busy || refs.length === 0}
              onClick={() => void merge(refs)}
            >
              <Merge size={14} strokeWidth={2} aria-hidden="true" />
              Merge {refs.length}
            </Button>
          </div>
          <Accounts
            accounts={view.sure}
            checked={checked}
            onToggle={toggle}
            onToggleAll={toggleAll}
          />
          {view.tiedCount ? (
            <section className="dup" aria-label="Not sure">
              <h2>Not sure</h2>
              <Accounts accounts={view.tied} checked={checked} onToggle={toggle} />
            </section>
          ) : null}
        </div>
      ) : null}
    </>
  );
};
