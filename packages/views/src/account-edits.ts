import type { Account } from "@finances/core";

export interface AccountPatch {
  userName?: string | null;
  hidden?: boolean;
}

export const patchAccount = (accounts: Account[], id: string, patch: AccountPatch): Account[] =>
  accounts.map((a) => {
    if (a.id !== id) return a;
    const { userName: _name, hidden: _hidden, ...rest } = a;
    const userName = patch.userName === undefined ? a.userName : patch.userName?.trim() || null;
    const hidden = patch.hidden === undefined ? a.hidden : patch.hidden;
    return { ...rest, ...(userName ? { userName } : {}), ...(hidden ? { hidden } : {}) };
  });

export const renamedTo = (draft: string, name: string): string | null | undefined => {
  const trimmed = draft.trim();
  return trimmed === name ? undefined : trimmed || null;
};
