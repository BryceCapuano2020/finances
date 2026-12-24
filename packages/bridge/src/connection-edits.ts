import { type BankEdits, bankEdits } from "@finances/views/connections/bank-edits";
import { type Change, request } from "./change.ts";
import type { Makers } from "./edits.ts";
import { flag, type Input, text } from "./input.ts";
import type { Apply } from "./world.ts";

const banks =
  (change: (all: BankEdits) => BankEdits): Apply =>
  (s) =>
    ({ ...s, bankEdits: { ...bankEdits(s), ...change(bankEdits(s)) } }) as typeof s;

export const keptBankEdits = (
  before: object | undefined,
  live: boolean,
): { bankEdits?: BankEdits } => {
  const { removed, merged: hidden } = before ? bankEdits(before) : {};
  const merged = live ? undefined : hidden;
  if (!removed && !merged) return {};
  return { bankEdits: { ...(removed && { removed }), ...(merged && { merged }) } };
};

const itemPath = (id: string) => `api/plaid/items/${encodeURIComponent(id)}`;

const refsOf = (input: Input) => {
  const refs = input.refs;
  if (!Array.isArray(refs) || refs.length === 0) throw new Error("refs must be a list");
  return refs as { keepId: string; removeId: string }[];
};

const merge = (refs: { keepId: string; removeId: string }[]): Change => {
  const gone = refs.map((r) => r.removeId);
  return {
    label: `Merged ${refs.length} ${refs.length === 1 ? "duplicate" : "duplicates"}`,
    apply: banks(({ merged = [] }) => ({ merged: [...merged, ...gone] })),
    requests: [request("POST", "api/duplicates/merge", { pairs: refs })],
    reread: true,
    undo: ([reply]) => ({
      label: null,
      apply: banks(({ merged = [] }) => ({ merged: merged.filter((id) => !gone.includes(id)) })),
      requests: reply?.changeId ? [request("POST", `api/changes/${reply.changeId}/undo`)] : [],
      reread: true,
    }),
  };
};

export const connectionMakers: Makers = {
  removeBank: (_, input) => {
    const id = text(input, "id");
    return {
      label: `Removed ${text(input, "name")}`,
      apply: banks(({ removed = [] }) => ({ removed: [...removed, id] })),
      requests: [request("DELETE", itemPath(id))],
      reread: true,
    };
  },
  resumeBank: (_, input) => {
    const id = text(input, "id");
    const at = text(input, "at");
    return {
      label: null,
      apply: banks(({ resumed }) => ({ resumed: { ...resumed, [id]: at } })),
      requests: [request("POST", `${itemPath(id)}/resume`)],
      reread: true,
    };
  },
  settleBank: (_, input) => {
    const id = text(input, "id");
    const how = flag(input, "saved") ? "saved" : "discarded";
    const at = text(input, "at");
    return {
      label: null,
      apply: banks(({ settled }) => ({ settled: { ...settled, [id]: { how, at } } })),
      requests: [],
    };
  },
  mergeDuplicates: (_, input) => merge(refsOf(input)),
};
