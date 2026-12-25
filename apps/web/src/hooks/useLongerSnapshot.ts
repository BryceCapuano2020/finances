import {
  addDays,
  type Snapshot as CoreSnapshot,
  editWithEvidence,
  longerStart,
  olderStart,
  withoutTransactions,
} from "@finances/core";
import { useEffect, useState } from "react";
import { getJson, writesSent, writesSettled } from "../api.ts";
import { useData } from "../data.tsx";
import { captureHeld } from "../lib/heldChanges.ts";
import { brandSnapshot, coreSnapshot, type Snapshot } from "../lib/merchant.ts";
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

const READ_DAYS = 730;

const readBack = async (today: string, since: string, enough: (read: Snapshot) => boolean) => {
  const reach = (to: string) => {
    const furthest = addDays(to, -READ_DAYS);
    return since > furthest ? since : furthest;
  };
  const span = (from: string, to: string) => readSaved(`/api/snapshot?from=${from}&to=${to}`);
  let from = reach(today);
  let read = await span(from, today);
  while (from > since && !enough(read)) {
    const to = addDays(from, -1);
    from = reach(to);
    const older = await span(from, to);
    read = {
      ...older,
      ...(read.mergedKeepIds ? { mergedKeepIds: read.mergedKeepIds } : {}),
      asOf: read.asOf,
      transactions: [...read.transactions, ...older.transactions],
    };
  }
  return read;
};

const never: (read: Snapshot) => boolean = () => false;

export const useLongerSnapshot = (wanted: boolean, since?: string, enough = never) => {
  const { snapshot, today, hiddenIds } = useData();
  const [read, setRead] = useState<{ of: Snapshot; hidden: unknown; longer: Snapshot | null }>();
  // A read of this snapshot that already answers is not read again when the question grows.
  const kept = read?.of === snapshot && read.hidden === hiddenIds ? read.longer : null;
  const answered = !!kept && enough !== never && (enough(kept) || !olderStart(coreSnapshot(kept)));
  useEffect(() => {
    if (!wanted || answered) return;
    let current = true;
    const keep = (longer: Snapshot | null) => {
      if (current) setRead({ of: snapshot, hidden: hiddenIds, longer });
    };
    readBack(today, since ?? longerStart(today), (s) => !current || enough(s)).then(
      (s) => keep(presentAccounts(withoutTransactions(s, hiddenIds))),
      () => keep(null),
    );
    return () => {
      current = false;
    };
  }, [wanted, answered, since, enough, snapshot, today, hiddenIds]);
  const mine = wanted && read?.of === snapshot ? read : undefined;
  return {
    longer: mine?.longer ?? undefined,
    loading: wanted && !mine,
    failed: mine?.longer === null,
  };
};
