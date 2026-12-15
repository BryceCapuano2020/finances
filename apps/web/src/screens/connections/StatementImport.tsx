import { type ParsedStatement, parseStatementFile } from "@finances/core";
import { CircleAlert, CircleCheck, FileUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { errorMessage, postJson } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { MoneyInput } from "../../components/MoneyField.tsx";
import { Select } from "../../components/Select.tsx";
import { StatusChip } from "../../components/StatusChip.tsx";
import { useToast } from "../../components/Toast.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { dateInputLabel } from "../../lib/dates.ts";
import { centsToInput, dollarsToCents, groupMoney, plannedLabel } from "../../lib/moneyInput.ts";
import {
  importableAccounts,
  isOwed,
  openingFor,
  statementDifference,
} from "../../lib/statementImport.ts";

interface Result {
  added: number;
  skipped: number;
  changeId: string | null;
}

const label = (cents: number): string => groupMoney(centsToInput(cents));

export const StatementImport = () => {
  const { snapshot, demo, refresh } = useData();
  const toast = useToast();
  const accounts = importableAccounts(snapshot.accounts);
  const [accountId, setAccountId] = useState("");
  const [parsed, setParsed] = useState<ParsedStatement | null>(null);
  const [opening, setOpening] = useState("");
  const [closing, setClosing] = useState("");
  const [fresh, setFresh] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const account = accounts.find((a) => a.id === accountId);
  const owed = account ? isOwed(account) : false;
  const openingCents = dollarsToCents(opening);
  const closingCents = dollarsToCents(closing);
  const difference =
    parsed && openingCents !== null && closingCents !== null
      ? statementDifference(parsed, openingCents, closingCents, owed)
      : null;
  const ties = difference === 0;

  const payload = useMemo(
    () =>
      parsed && account
        ? {
            account: account.id,
            start: parsed.start,
            end: parsed.end,
            opening_cents: openingCents,
            closing_cents: closingCents,
            owed,
            rows: parsed.rows,
          }
        : null,
    [parsed, account, openingCents, closingCents, owed],
  );

  useEffect(() => {
    setFresh(null);
    if (!ties || !payload || demo) return;
    let current = true;
    postJson<Result>("/api/statements/import?dryRun=1", payload)
      .then((r) => current && setFresh(r.added))
      .catch((e) => current && setError(errorMessage(e)));
    return () => {
      current = false;
    };
  }, [ties, payload, demo]);

  if (accounts.length === 0) return null;

  const pick = (id: string) => {
    setAccountId(id);
    const next = accounts.find((a) => a.id === id);
    if (parsed && next) {
      const guess = openingFor(parsed, isOwed(next));
      setOpening(guess === null ? "" : label(guess));
    }
  };

  const read = async (file: File | undefined) => {
    setError("");
    if (!file) return;
    const result = parseStatementFile(await file.text());
    if (!result.ok) {
      setParsed(null);
      setError(result.error);
      return;
    }
    setParsed(result.value);
    setClosing(result.value.closingCents === null ? "" : label(result.value.closingCents));
    const guess = openingFor(result.value, owed);
    setOpening(guess === null ? "" : label(guess));
  };

  const undo = async (changeId: string) => {
    try {
      await postJson(`/api/changes/${changeId}/undo`);
      await refresh();
    } catch (e) {
      toast.show(errorMessage(e));
    }
  };

  const confirm = async () => {
    if (!payload || !ties || demo) return;
    setBusy(true);
    try {
      const result = await postJson<Result>("/api/statements/import", payload);
      await refresh();
      setParsed(null);
      toast.show(
        `Added ${result.added} ${result.added === 1 ? "row" : "rows"}`,
        result.changeId ? { label: "Undo", run: () => undo(result.changeId as string) } : undefined,
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Import statement">
      <div className="si">
        <div className="si-pick">
          <Select
            label="Account"
            value={accountId}
            placeholder="Account"
            options={accounts.map((a) => ({ value: a.id, label: a.userName ?? a.name }))}
            onChange={pick}
          />
          <label className="btn si-file">
            <FileUp aria-hidden="true" strokeWidth={2} size={14} />
            File
            <input
              type="file"
              accept=".csv,.ofx,.qfx,text/csv"
              aria-label="Statement file"
              onChange={(e) => {
                void read(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <ErrorText message={error} />
        {parsed && account ? (
          <>
            <div className="si-figs">
              <div>
                <div className="px-label">Rows found</div>
                <div className="v">{parsed.rows.length}</div>
              </div>
              <div>
                <div className="px-label">From</div>
                <div className="v">{dateInputLabel(parsed.start)}</div>
              </div>
              <div>
                <div className="px-label">To</div>
                <div className="v">{dateInputLabel(parsed.end)}</div>
              </div>
              {fresh === null ? null : (
                <div>
                  <div className="px-label">New rows</div>
                  <div className="v">{fresh}</div>
                </div>
              )}
            </div>
            <div className="si-bal">
              <div className="field">
                Opening balance
                <MoneyInput aria-label="Opening balance" value={opening} onChange={setOpening} />
              </div>
              <div className="field">
                Closing balance
                <MoneyInput aria-label="Closing balance" value={closing} onChange={setClosing} />
              </div>
              {difference === null ? null : ties ? (
                <StatusChip icon={CircleCheck} label="Ties out" tone="pos" />
              ) : (
                <span className="si-off">
                  <StatusChip icon={CircleAlert} label="Does not tie out" tone="neg" />
                  <span className="num">{plannedLabel(Math.abs(difference))}</span>
                </span>
              )}
            </div>
            <div className="si-acts">
              <Button
                variant="primary"
                disabled={busy}
                aria-disabled={!ties || demo}
                title={demo ? "Not in demo" : undefined}
                onClick={() => void confirm()}
              >
                Import
              </Button>
              <Button variant="ghost" onClick={() => setParsed(null)}>
                Cancel
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </Card>
  );
};
