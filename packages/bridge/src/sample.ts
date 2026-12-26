import { DEMO_TODAY, rescaleLines } from "@finances/core";
import type { Change } from "./change.ts";
import { mapRows, type World } from "./world.ts";

const LONG_NAME = "Northwest Community Cooperative Market 2";

const replacedAccount = <S extends World["snapshot"]>(snapshot: S): S => ({
  ...snapshot,
  accounts: snapshot.accounts.map((a) => {
    if (a.id === "brokerage")
      return { ...a, source: "monarch", name: "Old investments", balanceCents: 2_000_000 };
    if (a.id !== "ira") return a;
    return { ...a, partOf: "brokerage", partCents: 5_820_000, partOn: "2026-11-01" };
  }),
});

export const sampleChange = ({ snapshot }: World): Change => {
  const [first, second] = [...snapshot.transactions]
    .filter((t) => t.date <= DEMO_TODAY && t.amountCents < 0 && t.categoryId && !t.reviewed)
    .sort((a, b) => b.date.localeCompare(a.date));
  const other = snapshot.categories.find((c) => c.kind === "expense" && c.id !== first?.categoryId);
  if (!first || !second || !other) return { label: null, apply: (s) => s, requests: [] };
  const half = Math.trunc(first.amountCents / 2);
  const lines = [
    { categoryId: first.categoryId, amountCents: half },
    { categoryId: other.id, amountCents: half },
  ];
  const splits = rescaleLines(half + half, first.amountCents, lines) ?? lines;
  return {
    label: null,
    requests: [],
    apply: (s) =>
      replacedAccount(
        mapRows((t) => {
          if (t.id === first.id) return { ...t, splits };
          return t.id === second.id ? { ...t, merchant: LONG_NAME } : t;
        })(s),
      ),
  };
};
