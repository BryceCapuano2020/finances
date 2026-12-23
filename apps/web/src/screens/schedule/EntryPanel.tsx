import {
  type CadenceChoice,
  cadenceChoices,
  type MonthDay,
  type ScheduleEntry,
  type ScheduleRow,
} from "@finances/core";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { errorMessage } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { DateField } from "../../components/DateField.tsx";
import { Drawer } from "../../components/Drawer.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { MoneyInput } from "../../components/MoneyField.tsx";
import { Select } from "../../components/Select.tsx";
import { useToast } from "../../components/Toast.tsx";
import { Segmented } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import type { ScheduleWrite } from "../../hooks/useSchedule.ts";
import { filterCategories } from "../../lib/merchant.ts";
import { type Draft, draftOf, inputOf, rebased } from "../../lib/scheduleDraft.ts";
import { endedText } from "../../lib/scheduleText.ts";
import { Switch } from "../budget/Switch.tsx";

const KINDS = { Paycheck: "paycheck", Bill: "bill", Subscription: "subscription" } as const;
type KindLabel = keyof typeof KINDS;
const KIND_LABELS = Object.keys(KINDS) as KindLabel[];
const kindLabel = (kind: ScheduleEntry["kind"]) =>
  KIND_LABELS.find((label) => KINDS[label] === kind) as KindLabel;

const DAYS = [
  ...Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
  { value: "last", label: "Last" },
];

const NONE = { value: "", label: "None" };

export const EntryPanel = ({
  row,
  write,
  busy,
  onClose,
  onSaved,
}: {
  row: ScheduleRow | null;
  write: ScheduleWrite;
  busy: boolean;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { snapshot, allAccounts, today } = useData();
  const stored = JSON.stringify(row?.entry ?? null);
  const [form, setForm] = useState(() => {
    const base = draftOf(row, today);
    return { stored, base, draft: base };
  });
  if (form.stored !== stored) {
    const base = draftOf(row, today);
    setForm({ stored, base, draft: rebased(form.base, form.draft, base) });
  }
  const { draft } = form;
  const [error, setError] = useState("");
  const amountId = useId();
  const set = (change: Partial<Draft>) =>
    setForm((f) => ({ ...f, draft: { ...f.draft, ...change } }));
  const toast = useToast();
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const entry = row?.entry;
  const title = row ? "Edit" : "Add";
  const name = row?.title ?? "";

  const send = async (work: Parameters<ScheduleWrite>[0], done: string) => {
    setError("");
    try {
      await write(work, done);
      onSaved();
    } catch (e) {
      if (open.current) setError(errorMessage(e));
      else toast.refuse(errorMessage(e));
    }
  };

  const save = (unread: string | null | undefined) => {
    if (unread) return setError(`${unread} needs YYYY-MM-DD`);
    const found = inputOf(draft, row, today);
    if ("error" in found) return setError(found.error);
    const { input } = found;
    const saved = draft.name.trim();
    if (!entry) return send((client) => client.add(input), `Added ${saved}`);
    if (Object.keys(input).length)
      return send((client) => client.edit(entry.id, input), `Saved ${saved}`);
    if (entry.state !== "suggested") return onClose();
    return send(
      (client) => client.decide([{ id: entry.id, decision: "confirm" }]),
      `Confirmed ${saved}`,
    );
  };

  const accounts = allAccounts.filter((a) => !a.hidden || a.id === draft.accountId);
  const categories = filterCategories(snapshot.categories, "");

  return (
    <Drawer label={`${title} ${name}`.trim()} dialog onClose={onClose}>
      <div className="row-between">
        <h2 className="sched-title">{title}</h2>
        <button type="button" className="btn ghost icon-only" aria-label="Close" onClick={onClose}>
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <form
        className="sched-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const unread = e.currentTarget.querySelector('.date-field[aria-invalid="true"]');
          void save(unread?.getAttribute("aria-label"));
        }}
      >
        <div className="sched-wide">
          <Segmented
            label="Kind"
            options={KIND_LABELS}
            value={kindLabel(draft.kind)}
            onChange={(label) => set({ kind: KINDS[label] })}
          />
        </div>
        <label className="field sched-wide">
          Name
          <input
            type="text"
            value={draft.name}
            maxLength={100}
            autoComplete="off"
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
        <div className="field">
          <label htmlFor={amountId}>Amount</label>
          <MoneyInput id={amountId} value={draft.amount} onChange={(amount) => set({ amount })} />
        </div>
        <div className="sched-check">
          <Switch
            label="Varies"
            name="Varies"
            checked={draft.varies}
            onChange={() => set({ varies: !draft.varies })}
          />
        </div>
        <Select
          label="How often"
          value={draft.choice}
          options={cadenceChoices.map((c) => ({ value: c, label: c }))}
          onChange={(choice) => set({ choice: choice as CadenceChoice })}
        />
        <div className="field">
          <span aria-hidden="true">Next date</span>
          <DateField label="Next date" value={draft.next} onChange={(next) => set({ next })} />
        </div>
        {draft.choice === "Twice a month" ? (
          <Select
            label="Second day"
            value={String(draft.second)}
            options={DAYS}
            onChange={(day) => set({ second: (day === "last" ? day : Number(day)) as MonthDay })}
          />
        ) : null}
        <Select
          label="Account"
          value={draft.accountId ?? ""}
          options={[NONE, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
          onChange={(id) => set({ accountId: id || null })}
        />
        <Select
          label="Category"
          value={draft.categoryId ?? ""}
          options={[NONE, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
          onChange={(id) => set({ categoryId: id || null })}
        />
        <div className="field">
          <span aria-hidden="true">Ends</span>
          <DateField
            label="Ends"
            value={draft.endsOn}
            clearable
            onChange={(endsOn) => set({ endsOn })}
          />
        </div>
        <div className="sched-wide">
          <ErrorText message={error} />
        </div>
        <div className="sched-buttons sched-wide">
          <Button type="submit" variant="primary" disabled={busy}>
            Save
          </Button>
          {entry ? (
            <>
              {entry.state === "suggested" ? (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void send(
                      (c) => c.decide([{ id: entry.id, decision: "dismiss" }]),
                      `Dismissed ${name}`,
                    )
                  }
                >
                  Dismiss
                </Button>
              ) : null}
              {row.status === "ended" ? null : (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void send(
                      (c) => c.decide([{ id: entry.id, decision: "end" }]),
                      endedText(name, entry, today),
                    )
                  }
                >
                  End
                </Button>
              )}
              <Button
                className="sched-delete"
                disabled={busy}
                onClick={() => void send((c) => c.remove(entry.id), `Deleted ${name}`)}
              >
                Delete
              </Button>
            </>
          ) : null}
        </div>
      </form>
    </Drawer>
  );
};
