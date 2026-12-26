import {
  type Snapshot as CoreSnapshot,
  editWithEvidence,
  longerStart,
  withoutTransactions,
} from "@finances/core";
import { useEffect, useState } from "react";
import { getJson, writesSent, writesSettled } from "../api.ts";
import { useData } from "../data.tsx";
import { captureHeld } from "../lib/heldChanges.ts";
import { brandSnapshot, type Snapshot } from "../lib/merchant.ts";
import { presentAccounts } from "../lib/presentAccounts.ts";

export const readSaved = async (path: string): Promise<Snapshot> => {
  for (;;) {
    await writesSettled();
    const sent = writesSent();
    const withHeld = captureHeld();
    const read = await getJson<CoreSnapshot>(path).then(brandSnapshot);
    if (writesSent() === sent) return editWithEvidence(read, withHeld);
  }
};

export const useLongerSnapshot = (wanted: boolean, since?: string) => {
  const { snapshot, today, hiddenIds } = useData();
  const [read, setRead] = useState<{ of: Snapshot; longer: Snapshot | null }>();
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    const keep = (longer: Snapshot | null) => {
      if (current) setRead({ of: snapshot, longer });
    };
    readSaved(`/api/snapshot?from=${since ?? longerStart(today)}&to=${today}`).then(
      (s) => keep(presentAccounts(withoutTransactions(s, hiddenIds))),
      () => keep(null),
    );
    return () => {
      current = false;
    };
  }, [wanted, since, snapshot, today, hiddenIds]);
  const mine = wanted && read?.of === snapshot ? read : undefined;
  return {
    longer: mine?.longer ?? undefined,
    loading: wanted && !mine,
    failed: mine?.longer === null,
  };
};
