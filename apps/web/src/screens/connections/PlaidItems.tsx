import type { Account } from "@finances/core";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { deleteJson, errorMessage, patchJson } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { StagedSlot } from "../../components/StagedSlot.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useResume } from "../../hooks/useResume.ts";
import { useStagedRemoval } from "../../hooks/useStagedRemoval.ts";
import type { PlaidItem } from "../../lib/plaid.ts";
import { AccountsPanel } from "./AccountsPanel.tsx";
import { BankRow } from "./BankRow.tsx";
import "./connections.css";

const DEMO_HINT = "Not in demo";

const NOTES = [
  "Banks sync on their own about every 12 hours.",
  "New accounts at a linked bank are not added until you add them.",
  "Keep by statement turns an account into a manual one. Its history stays.",
  "Removing a bank keeps every row already saved.",
];

export const PlaidItems = ({
  connect,
  error,
  detail,
  busy,
}: {
  connect: (kind: "banking" | "investments", itemId?: string, addAccounts?: boolean) => void;
  error: string;
  detail: string;
  busy: boolean;
}) => {
  const { plaidItems, plaidItemsFailed, snapshot, demo, edit, editSnapshot, refresh, nowMs } =
    useData();
  const toast = useToast();
  const resume = useResume();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const unavailable = demo || busy;

  const send = async (itemId: string) => {
    if (demo) return;
    try {
      await deleteJson(`/api/plaid/items/${itemId}`);
    } catch (e) {
      await refresh();
      toast.show(errorMessage(e));
    }
  };

  const removal = useStagedRemoval<PlaidItem>({
    keyOf: (item) => item.itemId,
    single: (item) => `Removed ${item.institutionName}`,
    commit: (items) => {
      const gone = new Set(items.map((i) => i.itemId));
      void edit(
        (d) => ({ ...d, plaidItems: d.plaidItems.filter((i) => !gone.has(i.itemId)) }),
        async () => {},
      );
      for (const item of items) void send(item.itemId);
    },
  });

  const remove = (item: PlaidItem) => {
    removal.stage(item);
    requestAnimationFrame(() =>
      (
        document.querySelector<HTMLElement>(
          `[data-remove]:not([data-remove="${CSS.escape(item.itemId)}"])`,
        ) ?? document.querySelector<HTMLElement>("[data-connect]")
      )?.focus({ preventScroll: true }),
    );
  };

  const keepByStatement = async (account: Account) => {
    try {
      await editSnapshot(
        (s) => ({
          ...s,
          accounts: s.accounts.map((a) => (a.id === account.id ? { ...a, source: "manual" } : a)),
        }),
        () => patchJson(`/api/accounts/${encodeURIComponent(account.id)}`, { source: "manual" }),
      );
      toast.show("Kept by statement");
    } catch (e) {
      toast.show(errorMessage(e));
    }
  };

  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="px">
      <details className="px-details">
        <summary>
          Details <ChevronDown aria-hidden="true" strokeWidth={2} />
        </summary>
        <ul>
          {NOTES.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </details>
      {plaidItemsFailed ? (
        <p className="muted pad" role="alert">
          Can't load banks <Button onClick={() => void refresh().catch(() => {})}>Retry</Button>
        </p>
      ) : plaidItems.every(removal.isStaged) ? (
        <p className="muted pad">No banks</p>
      ) : null}
      <div {...removal.listProps}>
        {plaidItems.map((item) => {
          const accounts = snapshot.accounts.filter(
            (a) =>
              (a.source === "plaid" || a.source === "manual") &&
              a.institution === item.institutionName &&
              !a.closedOn,
          );
          return (
            <StagedSlot
              key={item.itemId}
              staged={removal.isStaged(item)}
              holdSpace={removal.holdSpace}
            >
              <BankRow
                item={item}
                accountCount={accounts.length}
                nowMs={nowMs}
                expanded={open.has(item.itemId)}
                unavailable={unavailable}
                title={demo ? DEMO_HINT : undefined}
                panel={
                  <AccountsPanel
                    accounts={accounts}
                    onKeep={keepByStatement}
                    onRemove={() => remove(item)}
                    // A link still being made holds its own list of accounts, so none join it.
                    add={
                      item.status === "live"
                        ? {
                            run: () => !unavailable && connect("banking", item.itemId, true),
                            unavailable,
                            title: demo ? DEMO_HINT : undefined,
                          }
                        : undefined
                    }
                  />
                }
                onToggle={() => toggle(item.itemId)}
                onReview={() => {
                  window.location.hash = `/settings/connections/review?item=${encodeURIComponent(item.itemId)}`;
                }}
                onSignIn={() => connect("banking", item.itemId)}
                onAddAccounts={() => connect("banking", item.itemId, true)}
                onResume={() => resume(item)}
                onRemove={() => remove(item)}
              />
            </StagedSlot>
          );
        })}
      </div>
      <ErrorText message={error} />
      {error && detail ? (
        <details className="px-details">
          <summary>
            Details <ChevronDown aria-hidden="true" strokeWidth={2} />
          </summary>
          <p className="muted small">{detail}</p>
        </details>
      ) : null}
    </div>
  );
};
