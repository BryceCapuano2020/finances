import { type ReactNode, useMemo } from "react";
import { DataContext, useData } from "../data.tsx";
import { useHistorySnapshot } from "../hooks/useHistorySnapshot.ts";
import { PlaceSkeleton } from "./Skeleton.tsx";

const HEIGHT = 420;

export const HistoryWait = ({ retry }: { retry: (() => void) | null }) =>
  retry ? (
    <div className="empty" role="alert">
      <h2>Could not load this period</h2>
      <button type="button" className="btn primary" onClick={retry}>
        Retry
      </button>
    </div>
  ) : (
    <output className="history-wait" aria-label="Loading">
      <PlaceSkeleton height={HEIGHT} />
    </output>
  );

export const History = ({
  wanted,
  waiting,
  children,
}: {
  wanted: boolean;
  waiting: (retry: (() => void) | null) => ReactNode;
  children: ReactNode;
}) => {
  const data = useData();
  const { history, failed, retry } = useHistorySnapshot(wanted);
  const value = useMemo(
    () =>
      history
        ? { ...data, snapshot: history.snapshot, historyFrom: history.from, loaded: data.snapshot }
        : data,
    [data, history],
  );
  return (
    <DataContext.Provider value={value}>
      {wanted && !history ? waiting(failed ? retry : null) : children}
    </DataContext.Provider>
  );
};
