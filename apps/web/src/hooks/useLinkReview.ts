import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, errorMessage, getJson, postJson } from "../api.ts";
import { useData } from "../data.tsx";
import {
  type Choices,
  confirmBody,
  defaultAccepted,
  keptChoices,
  type LinkPreview,
  missingPicks,
  NOTHING_REPLACED,
  type Picks,
  type Replaced,
  replacementView,
  startOfReview,
  tickNone,
  tickPart,
  untickFor,
} from "../lib/plaidReview.ts";

export type ReviewStatus = "loading" | "ready" | "linking" | "failed" | "saved" | "discarded";

export interface LinkProgress {
  status?: string;
  done: number;
  total: number;
  error: string | null;
}

const POLL_MS = 1_500;
const NO_PROGRESS: LinkProgress = { done: 0, total: 0, error: null };
const DEMO_STOPPED: LinkProgress = {
  status: "linking",
  done: 3,
  total: 8,
  error: "Bank timed out",
};

const isStale = (e: unknown) =>
  e instanceof ApiError && (e.body as { stale?: boolean } | undefined)?.stale === true;

export const useLinkReview = (itemId: string) => {
  const { demo, edit, refresh, allAccounts, nowMs, plaidItems, today } = useData();
  const items = useRef(plaidItems);
  items.current = plaidItems;
  const [status, setStatus] = useState<ReviewStatus>("loading");
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [picks, setPicks] = useState<Picks>({});
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [replaced, setReplaced] = useState<Replaced>(NOTHING_REPLACED);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<LinkProgress>(NO_PROGRESS);
  const stale = useRef<(Choices & { preview: LinkPreview }) | null>(null);
  const base = `/api/plaid/items/${encodeURIComponent(itemId)}`;
  const held = plaidItems.some(
    (i) => i.itemId === itemId && (i.status === "live" || i.status === "paused"),
  );

  const load = useCallback(() => {
    let current = true;
    setStatus("loading");
    setPreview(null);
    setError("");
    const demoLinking =
      demo && items.current.some((i) => i.itemId === itemId && i.status === "linking");
    const linking: Promise<LinkProgress | null> = demo
      ? Promise.resolve(demoLinking ? DEMO_STOPPED : null)
      : getJson<LinkProgress>(`${base}/link`).catch(() => null);
    const source = linking.then<LinkProgress | LinkPreview>((state) =>
      state?.status === "linking"
        ? state
        : demo
          ? import("../fixturePlaid.ts").then((m) => m.demoLinkPreview(itemId))
          : getJson<LinkPreview>(`${base}/preview`).then((loaded) => {
              if (state?.error) setError(state.error);
              return loaded;
            }),
    );
    source.then(
      (loaded) => {
        if (!current) return;
        if (!("accounts" in loaded)) {
          setProgress(loaded);
          setStatus("linking");
          return;
        }
        setPreview(loaded);
        const kept = stale.current;
        stale.current = null;
        const start = kept
          ? keptChoices(kept.preview, kept, loaded, today)
          : { ...startOfReview(loaded, today), accepted: defaultAccepted(loaded.accounts) };
        setPicks(start.picks);
        setAccepted(new Set(start.accepted));
        setReplaced(start.replaced);
        setStatus("ready");
      },
      () => current && setStatus("failed"),
    );
    return () => {
      current = false;
    };
  }, [demo, itemId, base, today]);

  useEffect(load, [load]);

  useEffect(() => {
    if (status !== "linking" || progress.error) return;
    const timer = setTimeout(async () => {
      const state = await getJson<LinkProgress>(`${base}/link`).catch(() => null);
      if (!state) return setProgress((p) => ({ ...p }));
      if (state.status === "live" && !state.error) {
        await refresh();
        setStatus("saved");
      } else if (state.status === "linking") setProgress(state);
      else load();
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [status, progress, base, refresh, load]);

  const nameOf = useMemo(
    () => (id: string) => allAccounts.find((a) => a.id === id)?.name,
    [allAccounts],
  );

  const pick = (account: string, value: string | null) => {
    setError("");
    setPicks((current) => ({ ...current, [account]: value }));
    setReplaced((current) => untickFor(current, account, value));
  };

  const toggleLikely = (plaidId: string) => {
    setError("");
    setAccepted((current) => {
      const next = new Set(current);
      if (!next.delete(plaidId)) next.add(plaidId);
      return next;
    });
  };

  const togglePart = (account: string, whole: string) => {
    setError("");
    const next = tickPart(picks, replaced, account, whole);
    setPicks(next.picks);
    setReplaced(next.replaced);
  };

  const toggleNone = (whole: string) => {
    setError("");
    setReplaced((current) => tickNone(current, whole));
  };

  const chooseAll = (whole: string, all: boolean) => {
    setError("");
    setReplaced(({ parts, chosenAll }) => {
      const next = new Set(chosenAll);
      if (all) next.add(whole);
      else next.delete(whole);
      return { parts, chosenAll: next };
    });
  };

  const view = preview ? replacementView(preview, picks, replaced, today) : null;

  const linked = (state: LinkProgress | undefined) => {
    if (state?.status !== "linking") return false;
    setProgress(state);
    setStatus("linking");
    return true;
  };

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      if (demo) return await settle("confirm", "saved");
      const state = await postJson<LinkProgress>(
        `${base}/confirm`,
        confirmBody(picks, accepted, view?.replaced),
      );
      if (linked(state)) return;
      await refresh();
      if (state.error) return load();
      setStatus("saved");
    } catch (e) {
      if (e instanceof ApiError && e.status === 408) linked({ ...NO_PROGRESS, status: "linking" });
      else {
        if (isStale(e)) {
          if (preview) stale.current = { preview, picks, replaced, accepted };
          await refresh();
          load();
        }
        setError(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const finishLinking = async () => {
    setBusy(true);
    try {
      if (demo) return await settle("confirm", "saved");
      const state = await postJson<LinkProgress>(`${base}/confirm`, { matches: {} });
      if (!linked({ ...state, error: null })) load();
    } catch (e) {
      setProgress((p) => ({ ...p, error: errorMessage(e) }));
    } finally {
      setBusy(false);
    }
  };

  const settle = async (path: "confirm" | "discard", done: ReviewStatus) => {
    setBusy(true);
    setError("");
    try {
      await edit(
        (d) => ({
          ...d,
          plaidItems:
            path === "discard" && !held
              ? d.plaidItems.filter((i) => i.itemId !== itemId)
              : d.plaidItems.map((i) =>
                  i.itemId === itemId
                    ? {
                        ...i,
                        status: "live",
                        waiting: false,
                        lastSyncedAt: new Date(nowMs).toISOString(),
                      }
                    : i,
                ),
        }),
        () =>
          postJson(
            `/api/plaid/items/${encodeURIComponent(itemId)}/${path}`,
            path === "confirm" ? confirmBody(picks, accepted, view?.replaced) : {},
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
    held,
    preview,
    picks,
    accepted,
    busy,
    error,
    missing: missingPicks(picks),
    nameOf,
    pick,
    toggleLikely,
    view,
    togglePart,
    toggleNone,
    chooseAll,
    progress,
    confirm,
    finishLinking,
    discard: () => settle("discard", "discarded"),
    retry: load,
  };
};
