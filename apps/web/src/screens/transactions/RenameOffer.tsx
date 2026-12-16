import { useData } from "../../data.tsx";
import { sameMerchantIds } from "../../lib/transactionPatch.ts";

export const RenameOffer = ({
  from,
  to,
  exceptId,
  onRename,
}: {
  from: string;
  to: string;
  exceptId: string;
  onRename: () => void;
}) => {
  const { snapshot } = useData();
  const matches = sameMerchantIds(snapshot.transactions, from, exceptId).length;
  if (!matches) return null;
  return (
    <div className="rule-offer">
      <button type="button" className="btn ghost" onClick={onRename} data-rename-all>
        Rename every {from} row to {to}
      </button>
      <span className="muted small num">Matches {matches}</span>
    </div>
  );
};
