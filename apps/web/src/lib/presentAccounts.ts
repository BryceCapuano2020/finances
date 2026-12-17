import { accountDisplayName } from "@finances/core";
import type { Snapshot } from "./merchant.ts";

export const presentAccounts = (snapshot: Snapshot): Snapshot => ({
  ...snapshot,
  accounts: snapshot.accounts
    .filter((a) => !a.hidden)
    .map((a) => ({ ...a, sourceName: a.name, name: accountDisplayName(a) })),
});
