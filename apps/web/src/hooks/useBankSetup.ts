import { useEffect, useRef } from "react";
import { getJson } from "../api.ts";
import { useData } from "../data.tsx";
import { itemView, type PlaidItem } from "../lib/plaid.ts";

const CHECK_MS = 5_000;

export const useBankSetup = () => {
  const { plaidItems, plaidItemsFailed, nowMs, demo, takeIn } = useData();
  const settingUp =
    !demo &&
    (plaidItemsFailed ||
      plaidItems.some((item) => ["gathering", "linking"].includes(itemView(item, nowMs).kind)));
  const known = JSON.stringify(plaidItems);
  const asking = useRef(false);

  useEffect(() => {
    if (!settingUp) return;
    const ask = async () => {
      const { items } = await getJson<{ items: PlaidItem[] }>("/api/plaid/items");
      if (plaidItemsFailed || JSON.stringify(items) !== known) await takeIn();
    };
    const check = () => {
      if (asking.current) return;
      asking.current = true;
      void ask()
        .catch(() => undefined)
        .finally(() => {
          asking.current = false;
        });
    };
    let timer: ReturnType<typeof setInterval> | undefined;
    const follow = () => {
      clearInterval(timer);
      if (document.visibilityState === "visible") timer = setInterval(check, CHECK_MS);
    };
    const comeBack = () => {
      if (document.visibilityState === "visible") check();
      follow();
    };
    follow();
    document.addEventListener("visibilitychange", comeBack);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", comeBack);
    };
  }, [settingUp, known, plaidItemsFailed, takeIn]);
};
