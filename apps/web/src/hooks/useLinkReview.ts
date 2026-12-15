import { useCallback, useEffect, useMemo, useState } from "react";
import { errorMessage, getJson, postJson } from "../api.ts";
import { useData } from "../data.tsx";
import {
  confirmBody,
  defaultAccepted,
  initialPicks,
  type LinkPreview,
  missingPicks,
  type Picks,
} from "../lib/plaidReview.ts";

export type ReviewStatus = "loading" | "ready" | "failed" | "saved" | "discarded";

export const useLinkReview = (itemId: string) => {
  const { demo, edit, refresh, allAccounts, nowMs } = useData();
  const [status, setStatus] = useState<ReviewStatus>("loading");
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [picks, setPicks] = useState<Picks>({});
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    let current = true;
    setStatus("loading");
    setPreview(null);
    setError("");
    const source = demo
      ? import("../fixturePlaid.ts").then((m) => m.demoLinkPreview(itemId))
      : getJson<LinkPreview>(`/api/plaid/items/${encodeURIComponent(itemId)}/preview`);
    source.then(
      (loaded) => {
        if (!current) return;
        setPreview(loaded);
        setPicks(initialPicks(loaded.accounts));
        setAccepted(defaultAccepted(loaded.accounts));
        setStatus("ready");
      },
      () => current && setStatus("failed"),
    );
    return () => {
      current = false;
    };
  }, [demo, itemId]);

  useEffect(load, [load]);

  const nameOf = useMemo(
    () => (id: string) => allAccounts.find((a) => a.id === id)?.name,
    [allAccounts],
  );

  const pick = (account: string, value: string | null) =>
    setPicks((current) => ({ ...current, [account]: value }));

  const toggleLikely = (plaidId: string) =>
    setAccepted((current) => {
      const next = new Set(current);
      if (!next.delete(plaidId)) next.add(plaidId);
      return next;
    });

  const settle = async (path: "confirm" | "discard", done: ReviewStatus) => {
    setBusy(true);
    setError("");
    try {
      await edit(
        (d) => ({
          ...d,
          plaidItems:
            path === "discard"
              ? d.plaidItems.filter((i) => i.itemId !== itemId)
              : d.plaidItems.map((i) =>
                  i.itemId === itemId
                    ? { ...i, status: "live", lastSyncedAt: new Date(nowMs).toISOString() }
                    : i,
                ),
        }),
        () =>
          postJson(
            `/api/plaid/items/${encodeURIComponent(itemId)}/${path}`,
            path === "confirm" ? confirmBody(picks, accepted) : {},
          ),
      );
      if (!demo) await refresh();
      setStatus(done);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return {
    status,
    preview,
    picks,
    accepted,
    busy,
    error,
    missing: missingPicks(picks),
    nameOf,
    pick,
    toggleLikely,
    confirm: () => settle("confirm", "saved"),
    discard: () => settle("discard", "discarded"),
    retry: load,
  };
};
