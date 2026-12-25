import type { Account } from "@finances/core";
import { accountRowName } from "@finances/core";
import { errorMessage, patchJson, postJson } from "../../api.ts";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";

export const useCloseAccount = (account: Account) => {
  const { today, editSnapshot } = useData();
  const toast = useToast();

  const setClosed = (closedOn: string | undefined, send: () => Promise<unknown>) =>
    editSnapshot(
      (s) => ({
        ...s,
        accounts: s.accounts.map((a) => {
          if (a.id !== account.id) return a;
          const { closedOn: _, ...open } = a;
          return closedOn ? { ...open, closedOn } : open;
        }),
      }),
      send,
    ).catch((e) => toast.refuse(errorMessage(e)));

  return () => {
    let changeId: string | null = null;
    const closing = setClosed(today, async () => {
      const path = `/api/accounts/${encodeURIComponent(account.id)}`;
      ({ changeId } = await patchJson<{ changeId: string | null }>(path, { closed: true }));
    });
    toast.show(`${accountRowName(account)} closed`, {
      label: "Undo",
      run: () =>
        void closing.then(() =>
          setClosed(undefined, async () => {
            if (changeId) await postJson(`/api/changes/${changeId}/undo`);
          }),
        ),
    });
  };
};
