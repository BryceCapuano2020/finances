import { parentId, paybackNet } from "@finances/core";
import { useData } from "../../data.tsx";
import { useEditors } from "../../hooks/useEditors.ts";
import { chargesFor, paybackFor } from "../../lib/paybacks.ts";
import { Panel } from "../transactions/Panel.tsx";

export const TxDrawer = ({ id, onClose }: { id: string; onClose(): void }) => {
  const { snapshot, patchTransaction } = useData();
  const editors = useEditors();
  const links = snapshot.paybackLinks ?? [];
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const tx = byId.get(parentId(id));
  if (!tx) return null;
  const kinds = new Map(snapshot.categories.map((c) => [c.id, c.kind]));
  return (
    <Panel
      tx={tx}
      categories={snapshot.categories}
      tags={snapshot.tags ?? []}
      net={paybackNet(tx, links, byId)}
      charges={
        tx.amountCents > 0
          ? chargesFor(snapshot.transactions, tx, links).filter(
              (c) => kinds.get(c.categoryId ?? "") !== "income",
            )
          : []
      }
      paybackChargeId={paybackFor(tx, links)?.chargeId ?? ""}
      onSetPayback={(chargeId) => editors.setPayback(tx.id, chargeId)}
      onSetTags={editors.setTags}
      onCreateTag={editors.createTag}
      onSave={(change) => patchTransaction(tx.id, change)}
      onRenameAll={(from, to) => editors.renameMerchant(from, to, tx.id)}
      onSetRecurring={editors.setRecurring}
      onAddBill={editors.addBill}
      onEditLines={(change) => editors.editLines(tx.id, change)}
      onClose={onClose}
    />
  );
};
