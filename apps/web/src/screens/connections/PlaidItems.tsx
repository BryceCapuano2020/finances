import { useEffect, useRef, useState } from "react";
import { deleteJson, postJson } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useToast } from "../../components/Toast.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { staleAccounts } from "../../lib/networth.ts";
import { itemState, type PlaidItem } from "../../lib/plaid.ts";
import { openPlaidLink } from "../../lib/plaidLink.ts";
import { syncAge } from "../../lib/syncPill.ts";

const UNDO_MS = 5200;
const DEMO_HINT = "Not in demo";

export const usePlaidConnect = () => {
  const { refresh } = useData();
  const [error, run] = useAction();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const connect = async (kind: "banking" | "investments", itemId?: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await run(async () => {
        const { linkToken } = await postJson<{ linkToken: string }>(
          "/api/plaid/link-token",
          itemId ? { itemId } : { kind },
        );
        await openPlaidLink(linkToken, (publicToken, institutionName) =>
          run(async () => {
            if (itemId) {
              await postJson(`/api/plaid/items/${itemId}/repaired`);
            } else {
              await postJson("/api/plaid/exchange", {
                public_token: publicToken,
                institution_name: institutionName,
              });
            }
            await refresh();
          }),
        );
      });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return { error, run, connect, busy };
};

const byCreated = (a: PlaidItem, b: PlaidItem) => a.createdAt.localeCompare(b.createdAt);

export const PlaidItems = () => {
  const { plaidItems, snapshot, demo, edit, refresh, syncs, nowMs, today } = useData();
  const toast = useToast();
  const { error, run, connect, busy } = usePlaidConnect();
  const pending = useRef(new Map<string, () => void>());
  const stale = new Set(staleAccounts(snapshot.accounts, today).map((a) => a.institution));
  const plaidSync = syncs.plaid;
  const unavailable = demo || busy;

  const send = (itemId: string) =>
    run(async () => {
      if (demo) return;
      try {
        await deleteJson(`/api/plaid/items/${itemId}`);
      } catch (e) {
        await refresh();
        throw e;
      }
    });

  const flush = (itemId: string) => {
    pending.current.get(itemId)?.();
    pending.current.delete(itemId);
  };

  useEffect(() => {
    const open = pending.current;
    return () => {
      for (const send of open.values()) send();
    };
  }, []);

  const remove = (item: PlaidItem) => {
    const timer = setTimeout(() => flush(item.itemId), UNDO_MS);
    pending.current.set(item.itemId, () => {
      clearTimeout(timer);
      void send(item.itemId);
    });
    void edit(
      (d) => ({ ...d, plaidItems: d.plaidItems.filter((i) => i.itemId !== item.itemId) }),
      async () => {},
    );
    toast.show(`Removed ${item.institutionName}`, {
      label: "Undo",
      run: () => {
        clearTimeout(timer);
        pending.current.delete(item.itemId);
        void edit(
          (d) => ({ ...d, plaidItems: [...d.plaidItems, item].sort(byCreated) }),
          async () => {},
        );
      },
    });
  };

  return (
    <Card
      title="Institutions"
      aside={
        <>
          <Button
            aria-disabled={unavailable}
            title={demo ? DEMO_HINT : undefined}
            onClick={() => !unavailable && connect("banking")}
          >
            Bank or card
          </Button>
          <Button
            aria-disabled={unavailable}
            title={demo ? DEMO_HINT : undefined}
            onClick={() => !unavailable && connect("investments")}
          >
            Investments
          </Button>
        </>
      }
      flush
    >
      {plaidItems.length === 0 ? <p className="muted pad">No banks</p> : null}
      {plaidItems.map((item) => {
        const fed = snapshot.accounts
          .filter((a) => a.source === "plaid" && a.institution === item.institutionName)
          .map((a) => a.name);
        const base = itemState(item);
        const state = item.error
          ? base
          : plaidSync && !plaidSync.ok
            ? { label: "Failed", tone: "neg" }
            : stale.has(item.institutionName)
              ? { label: "Stale", tone: "caution" }
              : base;
        return (
          <div className="conn-row" key={item.itemId}>
            <div className="conn-name">
              <span>{item.institutionName}</span>
              {fed.length > 0 ? (
                <span className="muted small conn-fed" title={fed.join(", ")}>
                  {fed.length} {fed.length === 1 ? "account" : "accounts"}
                </span>
              ) : null}
            </div>
            <span className={state.tone}>{state.label}</span>
            <span className="muted small">
              {plaidSync ? syncAge(plaidSync.finishedAt, nowMs) : ""}
            </span>
            <div className="conn-actions">
              {item.error ? (
                <Button
                  variant="ghost"
                  aria-disabled={unavailable}
                  title={demo ? DEMO_HINT : undefined}
                  onClick={() => !unavailable && connect("banking", item.itemId)}
                >
                  Reconnect
                </Button>
              ) : null}
              <Button variant="ghost" onClick={() => remove(item)}>
                Remove
              </Button>
            </div>
          </div>
        );
      })}
      <ErrorText message={error} />
    </Card>
  );
};
