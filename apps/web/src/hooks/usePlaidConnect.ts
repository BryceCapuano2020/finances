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

  const connect = async (kind: "banking" | "investments", itemId?: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setDetail("");
    try {
      await run(async () => {
        const { linkToken } = await requestLinkToken(itemId, kind).catch((e) => {
          setDetail(e instanceof ApiError ? (e.detail ?? "") : "");
          throw e;
        });
        stashLink(sessionStorage, itemId ? { token: linkToken, itemId } : { token: linkToken });
        await openPlaidLink(linkToken, {
          onSuccess: (result) =>
            run(async () => {
              await finishLink(result, itemId);
              await refresh();
              toast.show(itemId ? "Signed in" : `Added ${result.institutionName || "bank"}`);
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
