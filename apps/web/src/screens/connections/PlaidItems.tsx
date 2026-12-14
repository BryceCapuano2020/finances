import { useRef, useState } from "react";
import { deleteJson, postJson } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { StagedSlot } from "../../components/StagedSlot.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { useStagedRemoval } from "../../hooks/useStagedRemoval.ts";
import { staleAccounts } from "../../lib/networth.ts";
import { bankState, fedLabel, type PlaidItem } from "../../lib/plaid.ts";
import { openPlaidLink } from "../../lib/plaidLink.ts";
import { syncAge } from "../../lib/syncPill.ts";
import { ConnRow } from "./ConnRow.tsx";

const DEMO_HINT = "Not in demo";

const usePlaidConnect = () => {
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

export const PlaidItems = () => {
  const { plaidItems, snapshot, demo, edit, refresh, syncs, nowMs, today } = useData();
  const { error, run, connect, busy } = usePlaidConnect();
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
    const others = plaidItems.filter((i) => i.itemId !== item.itemId && !removal.isStaged(i));
    const index = plaidItems.findIndex((i) => i.itemId === item.itemId);
    const next = others.find((i) => plaidItems.indexOf(i) > index) ?? others.at(-1);
    removal.stage(item);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          next ? `[data-remove="${CSS.escape(next.itemId)}"]` : "[data-connect]",
        )
        ?.focus(),
    );
  };

  return (
    <Card
      title="Institutions"
      aside={
        <>
          <Button
            aria-disabled={unavailable}
            title={demo ? DEMO_HINT : undefined}
            data-connect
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
      {plaidItems.every(removal.isStaged) ? <p className="muted pad">No banks</p> : null}
      <div {...removal.listProps}>
        {plaidItems.map((item) => {
          const fed = fedLabel(
            snapshot.accounts.filter(
              (a) => a.source === "plaid" && a.institution === item.institutionName,
            ),
          );
          const state = bankState(item, plaidSync, stale);
          const broken = item.error || (plaidSync && !plaidSync.ok);
          return (
            <StagedSlot
              key={item.itemId}
              staged={removal.isStaged(item)}
              holdSpace={removal.holdSpace}
            >
              <ConnRow
                name={item.institutionName}
                fed={fed}
                status={state}
                age={plaidSync ? syncAge(plaidSync.finishedAt, nowMs) : ""}
                actions={
                  <>
                    {broken ? (
                      <Button
                        variant="ghost"
                        aria-disabled={unavailable}
                        title={demo ? DEMO_HINT : undefined}
                        onClick={() => !unavailable && connect("banking", item.itemId)}
                      >
                        Reconnect
                      </Button>
                    ) : null}
                    <Button variant="ghost" data-remove={item.itemId} onClick={() => remove(item)}>
                      Remove
                    </Button>
                  </>
                }
              />
            </StagedSlot>
          );
        })}
      </div>
      <ErrorText message={error} />
    </Card>
  );
};
