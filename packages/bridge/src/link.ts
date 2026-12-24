import { editMovesOlderTotals, type PaybackLink } from "@finances/core";
import { type Change, request, serverId } from "./change.ts";
import { type Apply, findRow, type World } from "./world.ts";

const linked =
  (paybackId: string, link: PaybackLink | null): Apply =>
  (s) => ({
    ...s,
    paybackLinks: [
      ...(s.paybackLinks ?? []).filter((l) => l.paybackId !== paybackId),
      ...(link ? [link] : []),
    ],
  });

export const linkChange = (
  world: World,
  paybackId: string,
  chargeId: string | null,
  localId: string,
): Change => {
  findRow(world, paybackId);
  const before = (world.snapshot.paybackLinks ?? []).find((l) => l.paybackId === paybackId);
  if ((before?.chargeId ?? null) === chargeId)
    return { label: null, apply: (s) => s, requests: [] };
  const link = (id: string) =>
    chargeId === null ? null : { id, chargeId, paybackId, confirmed: true };
  return {
    row: paybackId,
    label: chargeId === null ? "Payback removed" : "Payback linked",
    apply: linked(paybackId, link(localId)),
    requests: [
      chargeId === null
        ? request("DELETE", `api/payback-links/${before?.id}`)
        : request("POST", "api/payback-links", { chargeId, paybackId }),
    ],
    reread: editMovesOlderTotals(world.snapshot, paybackId),
    settle: ([reply]) => linked(paybackId, link(serverId(reply, localId))),
    undo: (_, now) => linkChange(now, paybackId, before?.chargeId ?? null, `${localId}-back`),
  };
};
