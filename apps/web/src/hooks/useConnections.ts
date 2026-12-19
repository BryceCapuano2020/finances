import { useCallback, useEffect, useState } from "react";
import { deleteJson, getJson, patchJson } from "../api.ts";
import { useRouteReady } from "../components/RouteStage.tsx";
import { useData } from "../data.tsx";
import type { AgentConnection } from "../lib/connections.ts";

export type ConnectionsStatus = "loading" | "ready" | "failed";

export const useConnections = () => {
  const { demo } = useData();
  const [items, setItems] = useState<AgentConnection[]>([]);
  const [status, setStatus] = useState<ConnectionsStatus>("loading");

  const load = useCallback(() => {
    setStatus("loading");
    const source = demo
      ? import("../fixtureConnections.ts").then((m) => m.demoConnections())
      : getJson<AgentConnection[]>("/api/connections");
    source.then(
      (list) => {
        setItems(list);
        setStatus("ready");
      },
      () => setStatus("failed"),
    );
  }, [demo]);

  useEffect(load, [load]);
  useRouteReady(status !== "loading");

  const saveCap = async (id: string, cap: number) => {
    if (!demo) await patchJson(`/api/connections/${id}`, { daily_row_cap: cap });
    setItems((current) => current.map((c) => (c.id === id ? { ...c, daily_row_cap: cap } : c)));
  };

  const revoke = async (gone: AgentConnection[]): Promise<boolean> => {
    const ids = new Set(gone.map((c) => c.id));
    setItems((current) => current.filter((c) => !ids.has(c.id)));
    if (demo) return true;
    const results = await Promise.allSettled(
      gone.map((c) => deleteJson(`/api/connections/${c.id}`)),
    );
    const failed = results.some((r) => r.status === "rejected");
    if (failed) load();
    return !failed;
  };

  return { items, status, saveCap, revoke, retry: load };
};
