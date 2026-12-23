import { accountDisplayName, type Snapshot } from "@finances/core";

export const presentAccounts = <S extends Pick<Snapshot, "accounts">>(snapshot: S): S => ({
  ...snapshot,
  accounts: snapshot.accounts
    .filter((a) => !a.hidden)
    .map((a) => ({ ...a, sourceName: a.name, name: accountDisplayName(a) })),
});
