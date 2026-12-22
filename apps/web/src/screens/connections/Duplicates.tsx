import { type DuplicateAccount, selectedDuplicates } from "@finances/core";
import { CircleCheck, Merge } from "lucide-react";
import { useCallback, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { PageHead } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useDuplicates } from "../../hooks/useDuplicates.ts";
import { formatNet } from "../../lib/format.ts";
import { DuplicateRow } from "./DuplicateRow.tsx";
import "./duplicates.css";

const Accounts = ({
  accounts,
  checked,
  onToggle,
}: {
  accounts: DuplicateAccount[];
  checked: ReadonlySet<string>;
  onToggle: (removeId: string) => void;
}) => {
  const { allAccounts } = useData();
  return accounts.map(({ accountId, pairs }) => {
    const name = allAccounts.find((a) => a.id === accountId)?.name ?? "Account";
    return (
      <section key={accountId} className="dup-account" aria-label={name}>
        <h3>{name}</h3>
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
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const toggle = useCallback(
    (id: string) =>
      setToggled((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const picked = view ? selectedDuplicates(view, toggled) : [];
  const checked = new Set(picked.map((p) => p.removeId));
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
        <div className="dup-none">
          <CircleCheck size={20} strokeWidth={1.75} aria-hidden="true" />
          <h2>No duplicates</h2>
          <a className="btn" href="#/settings/connections">
            Connections
          </a>
        </div>
      ) : view ? (
        <div className="dup">
          <div className="dup-bar">
            <div className="tile">
              <div className="label">Charges</div>
              <div className="num value">{view.count}</div>
            </div>
            <div className="tile">
              <div className="label">Total</div>
              <div className="num value">{formatNet(-view.totalCents)}</div>
            </div>
            <Button
              variant="primary"
              disabled={busy || picked.length === 0}
              onClick={() => void merge(picked)}
            >
              <Merge size={14} strokeWidth={2} aria-hidden="true" />
              Merge {picked.length}
            </Button>
          </div>
          <Accounts accounts={view.sure} checked={checked} onToggle={toggle} />
          {view.tiedCount ? (
            <section className="dup-tied" aria-label="Tied">
              <h2>Tied</h2>
              <Accounts accounts={view.tied} checked={checked} onToggle={toggle} />
            </section>
          ) : null}
        </div>
      ) : null}
    </>
  );
};
