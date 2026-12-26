import { type ProposedEdit, type ScheduleRows, subscriptionCosts } from "@finances/core";
import { PER_YEAR } from "@finances/views/schedule-text";
import { CheckCheck, Plus } from "lucide-react";
import { useMemo, useRef } from "react";
import { errorMessage } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { useToast } from "../../components/Toast.tsx";
import { PageHead } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useEditorParam } from "../../hooks/useEditorParam.ts";
import { type ScheduleWrite, useSchedule } from "../../hooks/useSchedule.ts";
import { formatDollars, shownFormat } from "../../lib/format.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import type { ScheduleEdit } from "../../lib/scheduleClient.ts";
import { endedText } from "../../lib/scheduleText.ts";
import { EntryPanel } from "./EntryPanel.tsx";
import { EntryRow, type RowActions } from "./EntryRow.tsx";
import "./schedule.css";

const NEW = "new";

const GROUPS = [
  ["paychecks", "Paychecks"],
  ["bills", "Bills"],
  ["subscriptions", "Subscriptions"],
] as const;

const acceptedFields = (edit: ProposedEdit): ScheduleEdit | null => {
  if (edit.reason === "amount") return { amountCents: edit.amountCents, amountFrom: edit.since };
  if (edit.reason === "payee") return { addPayees: [edit.payee] };
  return null;
};

const offeredValue = (edit: ProposedEdit) => {
  if (edit.reason === "amount") return edit.amountCents;
  return edit.reason === "ended" ? edit.endsOn : edit.payee;
};

const rowsOf = (rows: ScheduleRows) => GROUPS.flatMap(([key]) => rows[key]);

export const Schedule = () => {
  const { view, status, busy, write, refocus, retry } = useSchedule();
  const toast = useToast();
  const { snapshot, today } = useData();
  const costs = useMemo(
    () => subscriptionCosts(coreSnapshot(snapshot), today, { whole: shownFormat().whole }),
    [snapshot, today],
  );
  const { editing, edit, leave } = useEditorParam("entry");
  const rows = view?.rows;
  const all = rows ? rowsOf(rows) : [];
  const open = all.find((r) => r.entry.id === editing) ?? null;
  const panel = editing === NEW || open;
  const current = useRef({ editing, leave });
  current.current = { editing, leave };
  const close = (id: string | null) => {
    if (current.current.editing !== id) return;
    current.current.leave();
    refocus(id ?? undefined);
  };

  const act = async (work: Parameters<ScheduleWrite>[0], done: string, id?: string) => {
    try {
      await write(work, done);
    } catch (e) {
      toast.refuse(errorMessage(e));
      await retry();
    }
    refocus(id);
  };

  const actions: RowActions = {
    busy,
    onOpen: edit,
    onConfirm: ({ entry, title }) => {
      if (entry.cadence.every === "unknown") return edit(entry.id);
      void act(
        (c) => c.decide([{ id: entry.id, decision: "confirm" }]),
        `Confirmed ${title}`,
        entry.id,
      );
    },
    onEnd: ({ entry, title }) =>
      void act(
        (c) => c.decide([{ id: entry.id, decision: "end" }]),
        endedText(title, entry, today),
        entry.id,
      ),
    onDismiss: ({ entry, title }, offer) =>
      void act(
        (c) =>
          c.decide([
            {
              id: entry.id,
              decision: "dismiss-edit",
              reason: offer.reason,
              value: offeredValue(offer),
            },
          ]),
        `Dismissed ${title}`,
        entry.id,
      ),
    onAccept: (row, offer) => {
      const { id } = row.entry;
      const fields = acceptedFields(offer);
      void act(
        (c) =>
          fields
            ? c.edit(id, fields)
            : c.decide([
                {
                  id,
                  decision: "end",
                  ...(offer.reason === "ended" && { endsOn: offer.endsOn }),
                },
              ]),
        `Updated ${row.title}`,
        id,
      );
    },
  };

  const confirmIds = rows?.confirmIds ?? [];

  return (
    <div className="sched">
      <PageHead stable title="Bills and paychecks">
        {confirmIds.length > 1 ? (
          <Button
            disabled={busy}
            onClick={() =>
              void act(
                (c) => c.decide(confirmIds.map((id) => ({ id, decision: "confirm" }))),
                `Confirmed ${confirmIds.length}`,
              )
            }
          >
            <CheckCheck size={14} strokeWidth={2} aria-hidden="true" />
            Confirm all {confirmIds.length}
          </Button>
        ) : null}
        <Button variant="primary" onClick={() => edit(NEW)}>
          <Plus size={14} strokeWidth={2} aria-hidden="true" />
          Add
        </Button>
      </PageHead>
      {status === "failed" ? (
        <div className="empty" role="alert">
          <h2>Can't load</h2>
          <Button variant="primary" onClick={() => void retry()}>
            Retry
          </Button>
        </div>
      ) : null}
      {status === "loading" ? <div className="list-hold" aria-hidden="true" /> : null}
      {rows
        ? GROUPS.map(([key, label]) =>
            rows[key].length ? (
              <section key={key} className="sched-group" aria-label={label}>
                <div className="sched-group-head">
                  <h2>{label}</h2>
                  {key === "subscriptions" && costs.totalCents !== null ? (
                    <span className="sched-yearly" data-yearly-total>
                      {PER_YEAR} <span className="num">{formatDollars(costs.totalCents)}</span>
                    </span>
                  ) : null}
                </div>
                <ul>
                  {rows[key].map((row) => (
                    <EntryRow
                      key={row.entry.id}
                      row={row}
                      cost={costs.rows.get(row.entry.id)}
                      actions={actions}
                    />
                  ))}
                </ul>
              </section>
            ) : null,
          )
        : null}
      {panel ? (
        <EntryPanel
          key={editing}
          row={open}
          write={write}
          busy={busy}
          onClose={() => close(editing)}
          onSaved={() => close(editing)}
        />
      ) : null}
    </div>
  );
};
