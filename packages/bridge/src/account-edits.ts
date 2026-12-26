import { type Account, accountRowName, closableByHand, withDefaults } from "@finances/core";
import { type AccountPatch, patchAccount, renamedTo } from "@finances/views/account-edits";
import { type Change, request } from "./change.ts";
import type { Making } from "./edits.ts";
import { flag, type Input, text } from "./input.ts";
import type { Apply, World } from "./world.ts";

const found = ({ snapshot }: World, id: string): Account => {
  const account = snapshot.accounts.find((a) => a.id === id);
  if (!account) throw new Error("Account not found");
  return account;
};

const path = (id: string) => `api/accounts/${encodeURIComponent(id)}`;

const each =
  (id: string, change: (a: Account) => Account): Apply =>
  (s) => ({ ...s, accounts: s.accounts.map((a) => (a.id === id ? change(a) : a)) });

const patched = (id: string, patch: AccountPatch): Change => ({
  label: null,
  apply: (s) => ({ ...s, accounts: patchAccount(s.accounts, id, patch) }),
  requests: [request("PATCH", path(id), patch)],
});

const nothing: Change = { label: null, apply: (s) => s, requests: [] };

const rename = ({ world }: Making, input: Input): Change => {
  const id = text(input, "id");
  const account = found(world, id);
  const before = account.userName ?? null;
  const userName = renamedTo(text(input, "name"), accountRowName(account));
  if (userName === undefined || userName === before) return nothing;
  return {
    ...patched(id, { userName }),
    label: "Renamed",
    undo: (_replies, later) =>
      (found(later, id).userName ?? null) === userName
        ? patched(id, { userName: before })
        : nothing,
  };
};

const hide = ({ world }: Making, input: Input): Change => {
  const id = text(input, "id");
  const hidden = flag(input, "hidden");
  const name = accountRowName(found(world, id));
  if (!hidden) return patched(id, { hidden });
  return {
    ...patched(id, { hidden }),
    label: `${name} hidden`,
    undo: () => patched(id, { hidden: false }),
  };
};

const close = ({ world, today }: Making, input: Input): Change => {
  const id = text(input, "id");
  const name = accountRowName(found(world, id));
  const reopen = each(id, ({ closedOn: _, ...open }) => open);
  return {
    label: `${name} closed`,
    apply: each(id, (a) => ({ ...a, closedOn: today })),
    requests: [request("PATCH", path(id), { closed: true })],
    undo: ([reply]) => ({
      label: null,
      apply: reopen,
      requests: reply?.changeId ? [request("POST", `api/changes/${reply.changeId}/undo`)] : [],
    }),
  };
};

const unchanged: Apply = (s) => s;

const closeImported = ({ world, today }: Making, input: Input): Change => {
  const id = text(input, "id");
  const name = accountRowName(found(world, id));
  if (!closableByHand(world.snapshot.accounts, id))
    throw new Error("This account can no longer be closed");
  const onceTaken = (change: (a: Account) => Account, requests: Change["requests"]) => ({
    apply: unchanged,
    settle: () => each(id, change),
    requests,
  });
  return {
    ...onceTaken(
      (a) => ({ ...a, closedOn: today }),
      [request("PATCH", path(id), { closed: true })],
    ),
    label: `${name} closed`,
    undo: ([reply]) =>
      reply && !reply.changeId
        ? nothing
        : {
            label: null,
            ...onceTaken(
              ({ closedOn: _, ...open }) => open,
              reply ? [request("POST", `api/changes/${reply.changeId}/undo`)] : [],
            ),
          },
  };
};

const keepByStatement = ({ world }: Making, input: Input): Change => {
  const id = text(input, "id");
  found(world, id);
  return {
    label: null,
    apply: each(id, (a) => ({ ...a, source: "manual" })),
    requests: [request("PATCH", path(id), { source: "manual" })],
  };
};

const backfill = (_making: Making, input: Input): Change => {
  const netWorthBackfill = flag(input, "on");
  return {
    label: null,
    apply: (s) => ({
      ...s,
      preferences: { ...withDefaults(s.preferences ?? {}), netWorthBackfill },
    }),
    requests: [request("PATCH", "api/preferences", { netWorthBackfill })],
  };
};

const undoChange = (_making: Making, input: Input): Change => ({
  label: null,
  apply: (s) => s,
  requests: [request("POST", `api/changes/${encodeURIComponent(text(input, "id"))}/undo`)],
  reread: true,
});

export const accountMakers = {
  renameAccount: rename,
  hideAccount: hide,
  closeAccount: close,
  closeImported,
  keepByStatement,
  backfill,
  undoChange,
};
