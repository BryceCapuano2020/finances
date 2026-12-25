import { historyLimits, withoutTransactions } from "@finances/core";
import { useEffect, useMemo, useState } from "react";
import { useData } from "../data.tsx";
import { coreSnapshot, type Snapshot } from "../lib/merchant.ts";
import { presentAccounts } from "../lib/presentAccounts.ts";
import { readSaved } from "./useLongerSnapshot.ts";

const VIEW_ONLY = new Set(["preferences", "viewSettings"]);

const sameRows = (a: Snapshot, b: Snapshot): boolean =>
  Object.keys({ ...a, ...b }).every((key) => {
    const [was, now] = [a[key as keyof Snapshot], b[key as keyof Snapshot]];
    if (VIEW_ONLY.has(key) || was === now) return true;
    return key === "accounts" && JSON.stringify(was) === JSON.stringify(now);
  });

type Read = { of: Snapshot; got: Snapshot | null };

let shared: Read | undefined;

export const useHistorySnapshot = (wanted: boolean) => {
  const { snapshot, today, hiddenIds } = useData();
  const [read, setRead] = useState(shared);
  const fresh = read !== undefined && sameRows(read.of, snapshot);
  useEffect(() => {
    if (!wanted || fresh) return;
    let current = true;
    const keep = (got: Snapshot | null) => {
      if (got) shared = { of: snapshot, got };
      if (current) setRead({ of: snapshot, got });
    };
    readSaved(`/api/snapshot?to=${today}`).then(keep, () => keep(null));
    return () => {
      current = false;
    };
  }, [wanted, fresh, snapshot, today]);
  const got = wanted ? read?.got : undefined;
  const history = useMemo(() => {
    if (!got) return undefined;
    const { preferences, viewSettings } = snapshot;
    return {
      from: historyLimits(coreSnapshot(snapshot), today).first,
      snapshot: {
        ...presentAccounts(withoutTransactions(got, hiddenIds)),
        ...(preferences && { preferences }),
        ...(viewSettings && { viewSettings }),
      },
    };
  }, [got, snapshot, today, hiddenIds]);
  return {
    history,
    fresh,
    failed: fresh && read?.got === null,
    retry: () => setRead(undefined),
  };
};
