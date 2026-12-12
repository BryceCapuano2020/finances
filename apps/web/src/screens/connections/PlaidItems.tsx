import { deleteJson, postJson } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { itemState } from "../../lib/plaid.ts";
import { openPlaidLink } from "../../lib/plaidLink.ts";

export const usePlaidConnect = () => {
  const { refresh } = useData();
  const [error, run] = useAction();

  const connect = (kind: "banking" | "investments", itemId?: string) =>
    run(async () => {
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

  return { error, run, connect };
};

export const PlaidItems = () => {
  const { plaidItems, snapshot, demo, edit } = useData();
  const { error, run, connect } = usePlaidConnect();

  const remove = (itemId: string, name: string) =>
    window.confirm(`Remove ${name}? Its sync stops.`) &&
    run(() =>
      edit(
        (d) => ({ ...d, plaidItems: d.plaidItems.filter((i) => i.itemId !== itemId) }),
        () => deleteJson(`/api/plaid/items/${itemId}`),
      ),
    );

  return (
    <Card
      title="Bank accounts"
      aside={
        <>
          <Button variant="primary" disabled={demo} onClick={() => connect("banking")}>
            Bank or card
          </Button>
          <Button disabled={demo} onClick={() => connect("investments")}>
            Investments
          </Button>
        </>
      }
      flush
    >
      <ErrorText message={error} />
      {plaidItems.length === 0 && snapshot.accounts.length === 0 ? (
        <p className="muted pad">No accounts connected.</p>
      ) : null}
      {plaidItems.map((item) => {
        const state = itemState(item);
        return (
          <div className="row-between line pad" key={item.itemId}>
            <span>{item.institutionName}</span>
            <span className={`${state.tone} grow-left`}>{state.label}</span>
            {item.error ? (
              <button
                type="button"
                className="btn ghost"
                onClick={() => connect("banking", item.itemId)}
              >
                Reconnect
              </button>
            ) : null}
            <button
              type="button"
              className="btn ghost"
              onClick={() => remove(item.itemId, item.institutionName)}
            >
              Remove
            </button>
          </div>
        );
      })}
    </Card>
  );
};
