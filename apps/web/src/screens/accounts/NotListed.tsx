import type { Account } from "@finances/core";
import { accountRowName } from "@finances/core";
import { CircleSlash } from "lucide-react";
import { errorMessage, patchJson, postJson } from "../../api.ts";
import { Chip } from "../../components/Chip.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";

/** The mark on an account the bank has left out of its answers, with the way to close it. */
export const NotListed = ({ account }: { account: Account }) => {
  const { demo, today, editSnapshot } = useData();
  const toast = useToast();
  const name = accountRowName(account);
  if (!account.bankLastReportedOn) return null;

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

  const close = () => {
    let changeId: string | null = null;
    const closing = setClosed(today, async () => {
      const path = `/api/accounts/${encodeURIComponent(account.id)}`;
      ({ changeId } = await patchJson<{ changeId: string | null }>(path, { closed: true }));
    });
    toast.show(`${name} closed`, {
      label: "Undo",
      run: () =>
        void closing.then(() =>
          setClosed(undefined, async () => {
            if (changeId) await postJson(`/api/changes/${changeId}/undo`);
          }),
        ),
    });
  };

  return (
    <span className="not-listed">
      <Chip tone="caution">
        <CircleSlash aria-hidden="true" strokeWidth={2} />
        Not listed by bank
      </Chip>
      <button
        type="button"
        className="btn ghost"
        aria-label={`Close account ${name}`}
        aria-disabled={demo}
        title={demo ? "Not in demo" : undefined}
        onClick={() => !demo && close()}
      >
        Close account
      </button>
    </span>
  );
};
