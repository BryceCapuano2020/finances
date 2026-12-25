import {
  type HandEntry,
  handAccountChoices,
  handEntryBody,
  type NewHandAccount,
  newHandName,
  withHandEntry,
  withoutHandEntry,
} from "@finances/core";
import { X } from "lucide-react";
import { useId, useState } from "react";
import { errorMessage, postJson } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { DateField } from "../../components/DateField.tsx";
import { Drawer } from "../../components/Drawer.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { MoneyInput } from "../../components/MoneyField.tsx";
import { Select } from "../../components/Select.tsx";
import { useToast } from "../../components/Toast.tsx";
import { Segmented } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { brandSnapshot, coreSnapshot, filterCategories } from "../../lib/merchant.ts";
import { dollarsToCents } from "../../lib/moneyInput.ts";

const DIRECTIONS = ["Charge", "Income"] as const;
const NEW = "new:";

export const AddEntry = ({ onClose }: { onClose: () => void }) => {
  const { snapshot, today, allAccounts, editSnapshot } = useData();
  const { open, fresh } = handAccountChoices(allAccounts);
  const accounts = [
    ...open.map((a) => ({ value: a.id, label: a.userName ?? a.name })),
    ...fresh.map((type) => ({ value: `${NEW}${type}`, label: newHandName(type), hint: "New" })),
  ];
  const [direction, setDirection] = useState<(typeof DIRECTIONS)[number]>("Charge");
  const [amount, setAmount] = useState("");
  const [merchant, setMerchant] = useState("");
  const [date, setDate] = useState(today);
  const [categoryId, setCategoryId] = useState("");
  const [account, setAccount] = useState(accounts[0]?.value ?? "");
  const [nowCash, setNowCash] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const amountId = useId();
  const nowId = useId();
  const made = account.startsWith(NEW) ? (account.slice(NEW.length) as NewHandAccount) : null;

  const nowLabel = made === "cash" ? "Cash now" : "Balance now";

  const save = async () => {
    const cents = dollarsToCents(amount);
    if (!cents) return setError("Enter an amount");
    if (!merchant.trim()) return setError("Enter a merchant");
    if (!account) return setError("Choose an account");
    const nowCents = made && nowCash.trim() ? dollarsToCents(nowCash) : 0;
    if (nowCents === null) return setError(`Enter ${nowLabel} as an amount`);
    const entry: HandEntry = {
      accountId: made ? null : account,
      newAccount: made,
      nowCents,
      date,
      cents,
      income: direction === "Income",
      merchant,
      categoryId: categoryId || null,
    };
    const ids = { row: `hand:${crypto.randomUUID()}`, account: `hand:${crypto.randomUUID()}` };
    setError("");
    setBusy(true);
    try {
      let changeId: string | null = null;
      await editSnapshot(
        (s) => brandSnapshot(withHandEntry(coreSnapshot(s), entry, ids)),
        async () => {
          const sent = await postJson<{ changeId: string | null }>(
            "/api/transactions",
            handEntryBody(entry),
          );
          changeId = sent.changeId;
        },
        () => true,
      );
      const undo = () =>
        editSnapshot(
          (s) => brandSnapshot(withoutHandEntry(coreSnapshot(s), ids)),
          () => (changeId ? postJson(`/api/changes/${changeId}/undo`) : Promise.resolve()),
          () => true,
        );
      toast.show(`Added ${merchant.trim()}`, {
        label: "Undo",
        run: () => void undo().catch((e) => toast.refuse(errorMessage(e))),
      });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Drawer label="Add transaction" dialog onClose={onClose}>
      <div className="row-between">
        <h2>Add transaction</h2>
        <button type="button" className="btn ghost icon-only" aria-label="Close" onClick={onClose}>
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <form
        className="add-form"
        noValidate
        onInput={() => setError("")}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="add-wide">
          <Segmented label="Kind" options={DIRECTIONS} value={direction} onChange={setDirection} />
        </div>
        <div className="field add-wide">
          <label htmlFor={amountId}>Amount</label>
          <MoneyInput
            id={amountId}
            className="add-amount num"
            value={amount}
            onChange={setAmount}
            autoComplete="off"
          />
        </div>
        <label className="field add-wide">
          Merchant
          <input
            type="text"
            value={merchant}
            maxLength={100}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => setMerchant(e.target.value)}
          />
        </label>
        <div className="field">
          <span aria-hidden="true">Date</span>
          <DateField label="Date" value={date} onChange={setDate} accepts={(d) => d <= today} />
        </div>
        <Select label="Account" value={account} options={accounts} onChange={setAccount} />
        {made ? (
          <div className="field add-wide">
            <label htmlFor={nowId}>{nowLabel}</label>
            <MoneyInput
              id={nowId}
              className="num"
              value={nowCash}
              onChange={setNowCash}
              autoComplete="off"
            />
          </div>
        ) : null}
        <div className="add-wide">
          <Select
            label="Category"
            value={categoryId}
            options={[
              { value: "", label: "Automatic" },
              ...filterCategories(snapshot.categories, "").map((c) => ({
                value: c.id,
                label: c.name,
              })),
            ]}
            onChange={setCategoryId}
          />
        </div>
        <div className="add-wide">
          <ErrorText message={error} />
        </div>
        <Button type="submit" variant="primary" className="add-wide add-save" disabled={busy}>
          Add
        </Button>
      </form>
    </Drawer>
  );
};
