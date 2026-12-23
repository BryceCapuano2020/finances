import { accountRowName } from "@finances/core";
import { type BankEdits, bankEdits } from "@finances/views/connections/bank-edits";
import { presentAccounts } from "@finances/views/present-accounts";
import { type Change, request } from "./change.ts";
import type { Makers } from "./edits.ts";
import { flag, type Input, text } from "./input.ts";
import type { Apply, World } from "./world.ts";

const banks =
  (change: (all: BankEdits) => BankEdits): Apply =>
  (s) =>
    ({ ...s, bankEdits: { ...bankEdits(s), ...change(bankEdits(s)) } }) as typeof s;

export const keptBankEdits = (before: object | undefined): { bankEdits?: BankEdits } => {
  const { removed, merged } = before ? bankEdits(before) : {};
  if (!removed && !merged) return {};
  return { bankEdits: { ...(removed && { removed }), ...(merged && { merged }) } };
};

const account = (world: World, id: string) => {
  const found = presentAccounts(world.snapshot).accounts.find((a) => a.id === id);
  if (!found) throw new Error("Account not found");
  return found;
};

const closed =
  (id: string, on: string | undefined): Apply =>
  (s) => ({
    ...s,
    accounts: s.accounts.map((a) => {
      if (a.id !== id) return a;
      const { closedOn: _, ...open } = a;
      return on ? { ...open, closedOn: on } : open;
    }),
  });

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
  closeAccount: ({ world, today }, input) => {
    const id = text(input, "id");
    const shut = account(world, id);
    return {
      label: `${accountRowName(shut)} closed`,
      apply: closed(id, today),
      requests: [request("PATCH", `api/accounts/${encodeURIComponent(id)}`, { closed: true })],
      undo: ([reply]) => ({
        label: null,
        apply: closed(id, undefined),
        requests: reply?.changeId ? [request("POST", `api/changes/${reply.changeId}/undo`)] : [],
      }),
    };
  },
  keepByStatement: ({ world }, input) => {
    const id = text(input, "id");
    account(world, id);
    return {
      label: null,
      apply: (s) => ({
        ...s,
        accounts: s.accounts.map((a) => (a.id === id ? { ...a, source: "manual" as const } : a)),
      }),
      requests: [request("PATCH", `api/accounts/${encodeURIComponent(id)}`, { source: "manual" })],
    };
  },
};
