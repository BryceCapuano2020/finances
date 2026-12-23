import { RefreshCw } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { errorMessage, postJson } from "../api.ts";
import { useData } from "../data.tsx";
import { bankSync } from "../lib/bankSync.ts";
import { Button } from "./Button.tsx";
import { useToast } from "./Toast.tsx";

const SYNC_TIMEOUT_MS = 300_000;

export const RefreshButton = ({ variant = "ghost" }: { variant?: "ghost" | "secondary" }) => {
  const { plaidItems, demo, bankSyncing, takeIn } = useData();
  const toast = useToast();
  const phase = useSyncExternalStore(bankSync.subscribe, bankSync.phase, bankSync.phase);
  const blocked = demo || phase !== "idle";
  const steps = { takeIn, failed: (e: unknown) => toast.refuse(errorMessage(e)) };

  // biome-ignore lint/correctness/useExhaustiveDependencies: follow once per read that reports a sync
  useEffect(() => {
    if (bankSyncing) void bankSync.follow(steps);
  }, [bankSyncing, plaidItems]);

  if (!plaidItems.some((item) => item.status === "live")) return null;
  return (
    <Button
      variant={variant}
      className="refresh"
      aria-label="Refresh"
      title={demo ? "Not in demo" : "Refresh"}
      aria-disabled={blocked}
      aria-busy={phase === "running" || undefined}
      onClick={() => {
        if (!blocked)
          void bankSync.press(() => postJson("/api/plaid/sync", {}, SYNC_TIMEOUT_MS), steps);
      }}
    >
      <RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
    </Button>
  );
};
