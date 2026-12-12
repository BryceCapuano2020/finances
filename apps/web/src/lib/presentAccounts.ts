import { accountDisplayName, type Snapshot } from "@finances/core";

export const presentAccounts = (snapshot: Snapshot): Snapshot => ({
  ...snapshot,
  accounts: snapshot.accounts
    .filter((a) => !a.hidden)
    .map((a) => ({ ...a, name: accountDisplayName(a) })),
});
