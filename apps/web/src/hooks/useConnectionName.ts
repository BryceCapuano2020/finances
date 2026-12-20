import { useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useData } from "../data.tsx";
import type { AgentConnection } from "../lib/connections.ts";

export const useConnectionName = (id: string | null, skip: boolean): string | null => {
  const { demo } = useData();
  const [found, setFound] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!id || skip || id === "app") return;
    let live = true;
    const list = demo
      ? import("../fixtureConnections.ts").then((m) => m.demoConnections())
      : getJson<AgentConnection[]>("/api/connections");
    list.then(
      (items) => {
        if (!Array.isArray(items)) return;
        const match = items.find((c) => c.id === id);
        if (live && match) setFound({ id, name: match.client_name });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [id, skip, demo]);
  return found?.id === id ? found.name : null;
};
