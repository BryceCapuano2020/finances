import { errorMessage, postJson } from "../api.ts";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import type { PlaidItem } from "../lib/plaid.ts";

export const useResume = () => {
  const { edit, refresh, demo, nowMs } = useData();
  const toast = useToast();
  return async (item: PlaidItem) => {
    try {
      await edit(
        (d) => ({
          ...d,
          plaidItems: d.plaidItems.map((i) =>
            i.itemId === item.itemId
              ? { ...i, status: "live", lastSyncedAt: new Date(nowMs).toISOString() }
              : i,
          ),
        }),
        () => postJson(`/api/plaid/items/${item.itemId}/resume`),
      );
      if (!demo) await refresh();
      toast.show(`Resumed ${item.institutionName}`);
    } catch (e) {
      toast.refuse(errorMessage(e));
    }
  };
};
