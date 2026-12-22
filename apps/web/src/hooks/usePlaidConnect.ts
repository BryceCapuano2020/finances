import { useRef, useState } from "react";
import { ApiError } from "../api.ts";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import { finishLink, requestLinkToken } from "../lib/plaidFlow.ts";
import { openPlaidLink } from "../lib/plaidLink.ts";
import { stashLink } from "../lib/plaidLinkStash.ts";
import { useAction } from "./useAction.ts";

export const usePlaidConnect = () => {
  const { refresh } = useData();
  const toast = useToast();
  const [error, run] = useAction();
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState("");
  const inFlight = useRef(false);

  const connect = async (kind: "banking" | "investments", itemId?: string, addAccounts = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setDetail("");
    try {
      await run(async () => {
        const { linkToken } = await requestLinkToken(itemId, kind, addAccounts).catch((e) => {
          setDetail(e instanceof ApiError ? (e.detail ?? "") : "");
          throw e;
        });
        const pending = itemId ? { token: linkToken, itemId } : { token: linkToken };
        stashLink(sessionStorage, addAccounts ? { ...pending, addAccounts } : pending);
        await openPlaidLink(linkToken, {
          onSuccess: (result) =>
            run(async () => {
              await finishLink(result, itemId, addAccounts);
              await refresh();
              const added = `Added ${result.institutionName || "bank"}`;
              toast.show(addAccounts ? "Accounts updated" : itemId ? "Signed in" : added);
            }),
        });
      });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return { error, detail, connect, busy };
};
