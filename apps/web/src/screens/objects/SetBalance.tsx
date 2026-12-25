import { type Account, withCorrection, withoutHandEntry } from "@finances/core";
import { useId, useState } from "react";
import { errorMessage, postJson } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { MoneyInput } from "../../components/MoneyField.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAlive } from "../../hooks/useAlive.ts";
import { brandSnapshot, coreSnapshot } from "../../lib/merchant.ts";
import { dollarsToCents } from "../../lib/moneyInput.ts";

export const SetBalance = ({ account }: { account: Account }) => {
  const { editSnapshot } = useData();
  const [amount, setAmount] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const alive = useAlive();
  const amountId = useId();

  if (amount === null)
    return (
      <Button className="set-balance" onClick={() => setAmount("")}>
        Set balance
      </Button>
    );

  const set = async (cents: number): Promise<void> => {
    const id = `hand:${crypto.randomUUID()}`;
    try {
      let changeId: string | null = null;
      await editSnapshot(
        (s) => brandSnapshot(withCorrection(coreSnapshot(s), account.id, cents, id)),
        async () => {
          const sent = await postJson<{ changeId: string | null }>(
            `/api/accounts/${account.id}/balance`,
            { balance_cents: cents },
          );
          changeId = sent.changeId;
        },
        () => true,
      );
      const undo = () =>
        editSnapshot(
          (s) => brandSnapshot(withoutHandEntry(coreSnapshot(s), { row: id, account: "" })),
          () => (changeId ? postJson(`/api/changes/${changeId}/undo`) : Promise.resolve()),
          () => true,
        );
      toast.show("Set the balance", {
        label: "Undo",
        run: () => void undo().catch((e) => toast.refuse(errorMessage(e))),
      });
      if (alive.current) setAmount(null);
    } catch (e) {
      if (!alive.current) {
        toast.refuse("Balance not set", { label: "Try again", run: () => set(cents) });
        return;
      }
      setError(errorMessage(e));
    } finally {
      if (alive.current) setSaving(false);
    }
  };

  const save = async () => {
    const cents = dollarsToCents(amount);
    if (cents === null) return setError("Enter an amount");
    setSaving(true);
    await set(cents);
  };

  return (
    <form
      className="set-balance-form"
      noValidate
      onInput={() => setError("")}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="field">
        <label htmlFor={amountId}>Balance now</label>
        <MoneyInput
          id={amountId}
          className="num"
          value={amount}
          onChange={setAmount}
          autoComplete="off"
          autoFocus
        />
      </div>
      <Button type="submit" variant="primary" disabled={saving}>
        Save
      </Button>
      <ErrorText message={error} />
    </form>
  );
};
